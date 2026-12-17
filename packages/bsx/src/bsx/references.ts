import type {
  BlokActionArgument,
  BlokAgentCall,
  BlokComponentNode,
  BlokComponentProp,
  BlokUtilCall,
} from '../renderer/runtime/types';
import {blokViewFor, defaultBlokView, isOpenEvent, type BlokView, type SpecComponent} from '../spec/catalogs';
import {LOCAL_SUGAR, PICK_FUNCTION, TEXT_NODE} from './parse';
import {AGENTS_ROOT, PICK_VERB, REFERENCE_SEPARATOR} from './expr';
import {valueFitsPort} from '../spec/locals';
import {bindingFits, fitOk, fits, literalPort} from '../spec/fit';
import {
  ASSET,
  bindingWrites,
  CALLBACK,
  CATALOG_ONLY_KINDS,
  OPEN_PORT,
  PORT_KINDS,
  portSummary,
  pythonRepr,
  type SpecPort,
} from '../spec/ports';
import {LOCAL_ANY, localDeclared, resolveLocals, type ResolvedLocal} from './infer';
import {
  blokCatalog,
  blokHeader,
  content,
  declarationProblem,
  declaredDependencies,
  dependenciesAction,
  dependenciesOwner,
  dependenciesTarget,
  DEPENDENCIES_COMPONENT,
  declaredQueries,
  declaredSubscriptions,
  headerProblem,
  isDeclaration,
  iterWithParents,
  LIKE_PROP,
  LET_COMPONENT,
  LOCAL_COMPONENT,
  LOGO_COMPONENT,
  blokLogoTree,
  letName,
  letProblem,
  letValue,
  localName,
  localProblem,
  QUERY_COMPONENT,
  SUBSCRIPTION_COMPONENT,
  VAR_COMPONENT,
  type BlokHeader,
  type DeclaredDependencies,
  type DeclaredQuery,
  type DeclaredSubscription,
} from './declared';
import {
  argFits,
  finding,
  kindIn,
  kindReads,
  loadVocabulary,
  type BlokFinding,
  type BlokKind,
  type BlokVocabulary,
  type DiagnosticFields,
  type VocabKind,
  type VocabRecordField,
} from '../spec/vocabulary';

/**
 * The v2 validator: a blok's tree (its `<Blok>` header and its declarations),
 * where it is mounted, and the catalogs that draw it. The port of arkitekt-spec's
 * `declare/blok/validate.py` (with `walk.py`), held to the `checked` cases of
 * the corpus (`core/blok/spec/bsx_v2.json`). The server runs the same rules on
 * save; here they mark the source while the author types.
 *
 * Every rule is a row of the vocabulary's diagnostic table, driven by its
 * data: the one reserved list, the per-kind root matrix, the record shapes,
 * the function signatures and the theme.
 */

/* -------------------------------------------------------------------------- */
/* The scope: where a blok is mounted (the corpus' `mount`)                  */
/* -------------------------------------------------------------------------- */

/** A port match, as the server's `PortMatchInput` spells it (snake_case, nulls allowed). */
export type BlokPortMatch = {
  key?: string | null;
  kind?: string | null;
  identifier?: string | null;
  nullable?: boolean | null;
  children?: readonly BlokPortMatch[] | null;
};

export type BlokScopeActionDependency = {
  key: string;
  demand?: {arg_matches?: readonly BlokPortMatch[] | null; return_matches?: readonly BlokPortMatch[] | null} | null;
};

export type BlokScopeStateDependency = {
  key: string;
  demand?: {matches?: readonly BlokPortMatch[] | null} | null;
};

/** A dependency of the blok; `self` types `self`. No `*_dependencies` (null) means any. */
export type BlokScopeDependency = {
  key: string;
  app?: string | null;
  version?: string | null;
  action_dependencies?: readonly BlokScopeActionDependency[] | null;
  state_dependencies?: readonly BlokScopeStateDependency[] | null;
};

/** A choice a local's port offers. */
export type BlokScopeLocalChoice = {value: unknown; label?: string | null; description?: string | null};

/** A local's port (an `ArgPortInput`): what it holds, its fields for a dict or model, its item for a list. */
export type BlokScopeLocalPort = {
  key: string;
  kind: string;
  identifier?: string | null;
  nullable?: boolean | null;
  default?: unknown;
  children?: readonly BlokScopeLocalPort[] | null;
  choices?: readonly BlokScopeLocalChoice[] | null;
  label?: string | null;
  description?: string | null;
};

/**
 * A local (vocabulary `locals`), as its `<local>` node declares it: an arg
 * port plus `persist`. Its kind is a port kind or `ANY`; left out (absent or
 * null), it is inferred from the tree (`resolveLocals`), and a given kind,
 * `ANY` included, is kept.
 */
export type BlokScopeLocal = Omit<BlokScopeLocalPort, 'kind'> & {kind?: string | null; persist?: boolean | null};

/** A local after inference: its kind always said. */
export type ResolvedBlokLocal = BlokScopeLocalPort & {persist?: boolean | null};

/** A class at its variant colons, those inside brackets left alone (`[&>*]:p-2`). */
const splitClass = (token: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const character of token) {
    if (character === '[') depth += 1;
    else if (character === ']') depth = Math.max(0, depth - 1);
    if (character === ':' && depth === 0) {
      parts.push(current);
      current = '';
    } else current += character;
  }
  parts.push(current);
  return parts;
};

/** What of the class `token` is outside the portable subset (`the before variant`), or null. */
export const unportableClass = (token: string, vocabulary: BlokVocabulary): string | null => {
  const parts = splitClass(token);
  const utility = (parts.pop() ?? '').replace(/^[!-]+/, '');
  for (const variant of parts) {
    if (variant.startsWith('[')) return 'an arbitrary variant';
    const name = variant.split('/')[0];
    if (vocabulary.unportableVariants.has(name) || vocabulary.unportableVariants.has(name.split('-[')[0])) return `the ${name} variant`;
  }
  if (utility.startsWith('[')) return 'an arbitrary property';
  if (utility.includes('[')) {
    const prefix = utility.split('-[')[0];
    return vocabulary.arbitraryValues.has(prefix) ? null : `an arbitrary value of ${prefix}`;
  }
  for (const prefix of vocabulary.unportableUtilities) {
    if (utility === prefix || utility.startsWith(`${prefix}-`)) return `the ${prefix} utility`;
  }
  return null;
};

/**
 * Where a blok is mounted: what its mount provides, which its reads and calls
 * resolve against (the spec's `BlokScope`, the corpus' `mount`, the record
 * `arkitekt check --json` hands the editor tooling). What the blok is (its kind
 * and context) and what it owns (its locals, queries and subscriptions) are
 * read off its tree, never from here.
 */
export type BlokCheckScope = {
  /** The kinds the mount takes (`app.blok`: agent; an action's `bloks=`: action or assign); empty or absent takes any. */
  kinds?: readonly string[] | null;
  /** What the mount is, for a message (`bloks= of process_slides`). */
  mount?: string | null;
  /**
   * What `self` and `deps.<key>` resolve against; a `self` entry types `self`,
   * which is open without one. Null: not mounted, every agent is taken as
   * written (`deps.<key>`, `Placed`/`Route` keys and `like` are not checked).
   */
  dependencies: readonly BlokScopeDependency[] | null;
  /** The keys `args.<key>` may read; null reads any. */
  args: readonly string[] | null;
  /** The catalog the blok's `<Blok>` names, as the mount saw it; informational (the tree says it). */
  catalog?: string | null;
  /** Per declared query, the shape of its value when its service's schema is known. */
  query_values?: Readonly<Record<string, BlokPortMatch>>;
  /** The assets `self.assets.<name>` may name; null (or absent) names any. */
  assets?: readonly string[] | null;
  /** Preview data, for the logo's foreach limit. */
  demo?: {deps?: unknown; args?: unknown; task?: unknown} | null;
  /** The port a port blok is the widget of, as a match: what `port.value` is typed as. Null (or absent) leaves the value open. */
  port?: BlokPortMatch | null;
  /**
   * Per action of the blok's own agent, that action's dependencies: what an
   * agent blok's `<dependencies key="cells" like="self.<action>" />` declares as
   * `deps.cells__<dependency>`. Null (or absent): not known here, they are then
   * taken as written.
   */
  workflows?: Readonly<Record<string, readonly BlokScopeDependency[]>> | null;
};

/** A blok checked on its own, mounted nowhere: what an editor checks from the source alone. */
export const unmountedBlokScope = (): BlokCheckScope => ({kinds: [], dependencies: null, args: null});

/** A blok mounted where `kinds` go, with `dependencies` (none by default): every agent it reads must be one of them. */
export const mountedBlokScope = (
  kinds: readonly string[] = [],
  dependencies: readonly BlokScopeDependency[] = [],
  args: readonly string[] | null = null,
): BlokCheckScope => ({kinds, dependencies, args});

const LOGO = 'LOGO';
const SCENE = 'SCENE';
const PANEL = 'PANEL';

const PICKER_COMPONENT = 'deppicker';
/** `cells.options.<dependency>`: the agents that fit a declared dependency, to pick among. */
const OPTIONS_SEGMENT = 'options';
/** What one of them reads as. */
const OPTION_FIELDS: readonly BlokPortMatch[] = [
  {key: 'id', kind: 'STRING'},
  {key: 'name', kind: 'STRING', nullable: true},
  {key: 'connected', kind: 'BOOL'},
  {key: 'picked', kind: 'BOOL'},
];

/** The dependency `<key>.<name>` of declared dependencies, as it is stored. */
export const referenceKey = (key: string, name: string): string => `${key}${REFERENCE_SEPARATOR}${name}`;

/** A stored dependency at its first separator: `[key, name]`, or null when it holds none. */
const splitReference = (dependency: string): [string, string] | null => {
  const at = dependency.indexOf(REFERENCE_SEPARATOR);
  return at < 0 ? null : [dependency.slice(0, at), dependency.slice(at + REFERENCE_SEPARATOR.length)];
};

/** The dependencies `declared` borrows, each keyed `<key>__<dependency>`; or what is wrong with its `like`. */
export const borrowedDependencies = (
  declared: DeclaredDependencies,
  workflows: Readonly<Record<string, readonly BlokScopeDependency[]>>,
): BlokScopeDependency[] | string => {
  const action = dependenciesAction(declared);
  if (action === null) return 'is not self.<action>';
  if (!Object.prototype.hasOwnProperty.call(workflows, action)) return `names no action of the app ('${action}')`;
  if (!workflows[action].length) return `names an action with no dependencies ('${action}')`;
  const taken = workflows[action].find(each => each.key === OPTIONS_SEGMENT || each.key === PICK_VERB || each.key.includes(REFERENCE_SEPARATOR));
  if (taken) return `names an action with a dependency called '${taken.key}', which cannot be read through a reference: rename that parameter of ${action}`;
  return workflows[action].map(dependency => ({...dependency, key: referenceKey(declared.key, dependency.key)}));
};

/**
 * `scope` with the dependencies an agent blok declares itself (`<dependencies>`)
 * among its dependencies, keyed `<key>__<dependency>` and demanded as their
 * action demands them. A declaration whose `like` does not resolve is left out
 * (the checker says why), as is every one where the app's actions are not
 * known (`workflows` null).
 */
export const boundScope = (tree: BlokComponentNode, scope: BlokCheckScope): BlokCheckScope => {
  const workflows = scope.workflows ?? null;
  if (workflows === null || blokHeader(tree)?.kind !== 'agent') return scope;
  const known = new Set((scope.dependencies ?? []).map(dependency => dependency.key));
  const borrowed: BlokScopeDependency[] = [];
  for (const declared of declaredDependencies(tree)) {
    const found = borrowedDependencies(declared, workflows);
    if (typeof found === 'string') continue;
    for (const dependency of found) {
      if (known.has(dependency.key)) continue;
      known.add(dependency.key);
      borrowed.push(dependency);
    }
  }
  return borrowed.length ? {...scope, dependencies: [...(scope.dependencies ?? []), ...borrowed]} : scope;
};

const CUSTOM_KIND: BlokKind = 'custom';

/**
 * `text` (a path, a call) as a custom blok writes it: a bound agent stored `deps.<key>`
 * reads `agents.<key>`; one through declared dependencies is left.
 */
const asWritten = (text: string): string => {
  if (!text.startsWith('deps.')) return text;
  const rest = text.slice('deps.'.length);
  return rest.split('.')[0].split('(')[0].includes(REFERENCE_SEPARATOR) ? text : `${AGENTS_ROOT}.${rest}`;
};

/** A context as a `<Blok context>` spells it (`PANEL` → `panel`). */
export const spelledContext = (context: string): string => context.toLowerCase();

/* -------------------------------------------------------------------------- */
/* Matches                                                                    */
/* -------------------------------------------------------------------------- */

/** Props whose value is the blok's dependency keys, written out (not paths): each must be a dependency. */
const DEPENDENCY_KEY_PROPS = new Set(['Placed.dep', 'Route.through']);

/** The kinds that have a run's dependencies: an action's own bloks, for a run and for starting one. */
const RUN_KINDS: readonly string[] = ['action', 'assign'];
const ASSIGN_KIND = 'assign';
/** The root of a port blok: the port it is the widget of. */
const PORT_ROOT = 'port';
/** The one field of `port` a control writes. */
const PORT_VALUE_FIELD = 'value';
const ASK_COMPONENT = 'ask';
const CHROME_NONE = 'none';
/** The language's elements whose children do not always show: a host part inside one still claims its slot. */
const CONDITIONAL_COMPONENTS: ReadonlySet<string> = new Set(['if', 'else', 'match', 'case', 'default', 'foreach', 'suspense', 'fallback', 'error']);
/** The one field of an agent that is not text. */
const AGENT_CONNECTED = 'connected';
/** Where an assign blok reads which arguments the caller decided. */
const GIVEN_FIELD = 'given';
/** Starts the run an assign blok prepares. */
const START_EFFECT = 'assign.start';

const OPEN_IDENTIFIER = '*';
const ITEM = '...';
const TOAST_COMPONENT = 'Toast';
const TOAST_TASK_PROP = 'task';
const CLASS_NAME = 'className';
const FOREACH = 'foreach';
const FOREACH_LET = 'let';
const FOREACH_INDEX = 'index';
const FOREACH_ITEMS = 'items';
const FOREACH_KEY = 'key';
/** An item of these kinds is no scalar: a foreach over it without key is keyed by position (`foreach.position_key`). */
const COMPOUND_KINDS: ReadonlySet<string> = new Set(['DICT', 'MODEL', 'LIST', 'UNION']);
const RETURNS_FIELD = 'returns';
const UNNAMED_RETURN = /^return[0-9]+$/;
const SUSPENSE = 'suspense';
const ERROR_SLOT = 'error';
const WHEN_PROP = 'when';
const DEBOUNCE_PROP = 'debounce';
/** When an element's callbacks run: any element may say it (`vocabulary.calls.timing`). */
const TIMING_PROPS: readonly string[] = [DEBOUNCE_PROP, 'throttle'];
/** `debounce="blur"`: wait until focus leaves the element. */
const BLUR = 'blur';
const LOCAL_EFFECTS: ReadonlySet<string> = new Set(Object.values(LOCAL_SUGAR));
const BIND_PROP = 'bind';
const REFETCH_FUNCTION = 'query.refetch';
const FETCH_MORE_FUNCTION = 'query.fetch_more';
/** Per query effect, the method BSX writes it as. */
const VERBS: Readonly<Record<string, string>> = {[REFETCH_FUNCTION]: 'refetch', [FETCH_MORE_FUNCTION]: 'fetch_more'};
/** Port kinds whose fields the port does not declare: a path below such a local is taken as written. */
const OPAQUE_KINDS: ReadonlySet<string> = new Set(['STRUCTURE', 'MEMORY_STRUCTURE', 'INTERFACE', 'UNION']);
const LITERAL_KINDS: readonly string[] = ['BOOL', 'INT', 'FLOAT'];

type Match = BlokPortMatch | null;

const openMatch = (key: string | null): BlokPortMatch => ({key, identifier: OPEN_IDENTIFIER});
const isOpen = (match: Match): boolean => match !== null && match.identifier === OPEN_IDENTIFIER;

const recordMatch = (
  key: string,
  fields: readonly VocabRecordField[],
  overrides?: Readonly<Record<string, BlokPortMatch>>,
): BlokPortMatch => ({
  key,
  kind: 'DICT',
  children: fields.map(field => {
    const override = overrides?.[field.key];
    if (override) return {...override, key: field.key};
    if (field.children) return {...recordMatch(field.key, field.children), nullable: field.nullable || null};
    if (field.kind === 'DICT' || field.kind === 'ANY' || field.kind === 'LIST') return openMatch(field.key);
    return {key: field.key, kind: field.kind, nullable: field.nullable || null};
  }),
});

/** A STRUCTURE as what may be read below it: the `structure` record (`object`, `__identifier`). */
const structureMatch = (structure: BlokPortMatch): BlokPortMatch => ({
  ...recordMatch(structure.key || 'structure', loadVocabulary().records.structure.fields),
  nullable: structure.nullable ?? null,
});

/** What a resolved path holds, as a catalog port: open where its shape is not known (`match_port`). */
const matchPort = (match: Match): SpecPort => {
  if (match === null || isOpen(match) || match.kind == null) return OPEN_PORT;
  return {
    kind: match.kind,
    ...(match.identifier ? {identifier: match.identifier} : {}),
    ...(match.nullable ? {nullable: true} : {}),
    ...(match.children?.length ? {children: match.children.map(child => ({key: child.key || ITEM, ...matchPort(child)}))} : {}),
  };
};

/** A local's port (or a field's) as a catalog port; open for ANY or none (`arg_port`). */
const localSpecPort = (port: BlokScopeLocalPort | null): SpecPort => {
  if (port === null || port.kind === LOCAL_ANY) return OPEN_PORT;
  return {
    kind: port.kind,
    ...(port.identifier ? {identifier: port.identifier} : {}),
    ...(port.nullable ? {nullable: true} : {}),
    ...(port.choices?.length ? {choices: port.choices.map(choice => ({value: choice.value}))} : {}),
    ...(port.children?.length ? {children: port.children.map(child => ({key: child.key, ...localSpecPort(child)}))} : {}),
  };
};

/** A catalog port as what a path below it may read: an event's payload field (`catalog_match`). */
const catalogMatch = (key: string, port: SpecPort): BlokPortMatch => {
  if (port.kind === null || !PORT_KINDS.includes(port.kind) || CATALOG_ONLY_KINDS.has(port.kind)) return openMatch(key);
  if (OPAQUE_KINDS.has(port.kind) && port.kind !== 'UNION') {
    return {key, kind: port.kind, identifier: port.identifier ?? null, nullable: port.nullable || null};
  }
  const children = (port.children ?? []).map(child => catalogMatch(child.key, child));
  return {key, kind: port.kind, nullable: port.nullable || null, children: children.length ? children : null};
};

const taskRecordMatch = (key: string, returns?: readonly BlokPortMatch[] | null): BlokPortMatch =>
  recordMatch(
    key,
    loadVocabulary().records.task.fields,
    returns && returns.length ? {returns: {key: 'returns', kind: 'DICT', children: returns}} : undefined,
  );

/* -------------------------------------------------------------------------- */
/* Walking                                                                    */
/* -------------------------------------------------------------------------- */

/** Where a value sits: the node, the prop, and which scoped roots are in force there. */
type Where = {node: BlokComponentNode; key: string; callback: boolean; inError: boolean};

const whereText = (where: Where): string => `${where.key} of <${where.node.component}> (${where.node.id})`;
const nodeContext = (node: BlokComponentNode): string => `<${node.component}> (${node.id})`;
const actionKeyFor = (call: BlokAgentCall): string => call.operation.split('.').pop() ?? call.operation;

const isEffect = (call: BlokUtilCall): boolean => loadVocabulary().functions.get(call.operation)?.effect === true;

/** Whether a prop holds a callback's one thing: a task call or an effect (`query.refetch` too). */
export const isCallbackValue = (prop: BlokComponentProp): boolean =>
  prop.agent_call != null || (prop.util_call != null && isEffect(prop.util_call));

/** A local's port as a match: its kind, identifier and fields. */
const portMatch = (port: BlokScopeLocalPort): BlokPortMatch => ({
  key: port.key,
  kind: port.kind,
  identifier: port.identifier ?? null,
  nullable: port.nullable ?? null,
  children: port.children?.length ? port.children.map(portMatch) : null,
});

/** Every name a task call writes its record to (`... into move`), with each call site. */
export const intoSites = (node: BlokComponentNode): Map<string, Array<{call: BlokAgentCall; site: string}>> => {
  const found = new Map<string, Array<{call: BlokAgentCall; site: string}>>();
  const visit = (current: BlokComponentNode) => {
    for (const prop of current.props ?? []) {
      if (prop.agent_call && prop.declares_value) {
        const sites = found.get(prop.declares_value) ?? [];
        sites.push({call: prop.agent_call, site: `${prop.key} of ${nodeContext(current)}`});
        found.set(prop.declares_value, sites);
      }
    }
    current.children?.forEach(visit);
  };
  visit(node);
  return found;
};

/** The loop variable a `foreach` declares. */
export const foreachLet = (node: BlokComponentNode): string | null => {
  if (node.component !== FOREACH) return null;
  return node.props?.find(prop => prop.key === FOREACH_LET && prop.declares_value)?.declares_value ?? null;
};

/** The name a `foreach` gives each item's position (`index="i"`), or null when it names none. */
export const foreachIndex = (node: BlokComponentNode): string | null => {
  if (node.component !== FOREACH) return null;
  return node.props?.find(prop => prop.key === FOREACH_INDEX && prop.declares_value)?.declares_value ?? null;
};

/** A `<local>` in scope: its node and the port it resolved to. */
type LocalBinding = {local: true; node: string; name: string; port: ResolvedBlokLocal};
type Binding = Match | LocalBinding;
const isLocalBinding = (binding: Binding | undefined): binding is LocalBinding =>
  binding !== null && binding !== undefined && (binding as LocalBinding).local === true;

type Scope = ReadonlyMap<string, Binding>;

/** What a name in scope is, for `roots.shadow`. */
const bindingWhat = (name: string, binding: Binding | undefined, into: ReadonlySet<string>): string => {
  if (isLocalBinding(binding)) return `the local ${binding.node}`;
  if (into.has(name)) return "a call's record";
  return 'a let';
};

const LOCAL_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const FIELD_PATH = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;

/** The kind of a GraphQL document's first operation: `query` (also for `{ ... }`), `mutation`, `subscription`, `fragment`. */
export const operationKeyword = (document: string): string => {
  const text = document.replace(/#[^\n]*/g, '').trimStart();
  if (text.startsWith('{')) return 'query';
  return /^[A-Za-z_]+/.exec(text)?.[0] ?? '';
};

/* -------------------------------------------------------------------------- */
/* The checker                                                                */
/* -------------------------------------------------------------------------- */

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const colourPattern = (vocabulary: BlokVocabulary): RegExp => {
  const utilities = [...vocabulary.theme.colourUtilities].sort((a, b) => b.length - a.length).map(escapeRegExp).join('|');
  const colours = vocabulary.theme.paletteColours.join('|');
  return new RegExp(`^(?<utility>${utilities})-(?<colour>${colours})(?:-(?<shade>\\d{2,3}))?(?:/\\d+)?$`);
};

const ARBITRARY_COLOUR = /^(?<utility>bg|text|border|ring|fill|stroke|from|via|to|outline|decoration|shadow)-\[(#|rgb|hsl|oklch|color)/;
const DIGITS = /^[0-9]+$/;

/**
 * What a blok of `kind` that reads an undeclared `deps.<key>` does about it
 * (the spec's `dependency_hint`):
 * - a custom or task blok declares it, to copy as it is: `dependencies=[AgentDependencyInput(key="laser")]`;
 * - an action blok's dependencies are its action's: ``add a dependency parameter `laser` to the action``;
 * - an agent blok declares it in its own tree: `<dependencies key="laser" like="self.<action>" />`.
 */
export const dependencyHint = (key: string, kind: BlokKind): string => {
  if (kind === 'action' || kind === 'assign' || kind === 'port') return `add a dependency parameter \`${key}\` to the action`;
  if (kind === 'agent') return `declare it in the blok: <dependencies key="${key}" like="self.<action>" />, then read ${key}.<dependency>`;
  return `dependencies=[AgentDependencyInput(key="${key}")]`;
};

/** How a string on a typed prop is written as the literal it meant (`fullWidth={true}`): the spec's `literal_hint`. */
export const literalHint = (key: string, value: string, kind: string): string => {
  const written = value.trim();
  let literal: string;
  if (kind === 'BOOL') {
    const lower = written.toLowerCase();
    literal = lower === 'true' || lower === 'false' ? lower : 'true';
  } else {
    const parsed = written === '' ? Number.NaN : Number(written);
    const number = Number.isFinite(parsed) ? parsed : 0;
    if (kind === 'INT') literal = String(Math.trunc(number));
    else literal = Number.isInteger(number) && !written.includes('.') ? String(Math.trunc(number)) : pythonFloat(number);
  }
  return `${key}={${literal}}`;
};

/** A float as Python's `repr` writes it (`1.0`, `0.5`, `1e+20`). */
const pythonFloat = (value: number): string => {
  if (Number.isInteger(value) && Math.abs(value) < 1e16) return `${value}.0`;
  return String(value);
};

const article = (kind: string): string => ('aeiou'.includes(kind[0] ?? '') ? 'n' : '');

const what = (prop: BlokComponentProp): string => {
  if (prop.agent_call) return 'a task call';
  if (prop.util_call) return prop.util_call.operation;
  if (prop.dynamic_value) return `the path ${prop.dynamic_value.path ?? ''}`;
  return `the value ${pythonRepr(prop.static_value)}`;
};

/** Every literal string of a `str.classes` call: list entries, object keys, branches. */
const classLiterals = (call: BlokUtilCall): string[] => {
  const literals: string[] = [];
  const visit = (args: readonly BlokActionArgument[]) => {
    for (const argument of args) {
      if (typeof argument.value_literal === 'string') literals.push(argument.value_literal);
      for (const nested of argument.value_dict ?? []) if (nested.key) literals.push(nested.key);
      if (argument.util_call) visit(argument.util_call.arguments ?? []);
      visit(argument.value_list ?? []);
    }
  };
  visit(call.arguments ?? []);
  return literals;
};

const stateMatch = (state: BlokScopeStateDependency): BlokPortMatch => ({
  key: state.key,
  kind: 'DICT',
  children: state.demand?.matches ?? null,
});

const argumentWhat = (argument: BlokActionArgument): string => {
  if (argument.value_path != null) return `the path ${argument.value_path}`;
  if (argument.util_call) return `a call of ${argument.util_call.operation}`;
  if (argument.value_list != null || argument.value_dict != null) return 'a list or object';
  return `the value ${pythonRepr(argument.value_literal)}`;
};

class Checker {
  readonly findings: BlokFinding[] = [];
  private readonly vocabulary = loadVocabulary();
  /** The kind's row in the blok's context (an action's logo reads only `task`). */
  private readonly kind: VocabKind;
  private readonly kindName: BlokKind;
  private readonly context: string;
  private readonly mounted: boolean;
  private readonly dependencies: Map<string, BlokScopeDependency>;
  /** Per `<local>` node id, its port with its kind resolved. */
  private readonly resolved: ReadonlyMap<string, ResolvedLocal>;
  private queries = new Map<string, DeclaredQuery>();
  private subscriptions = new Map<string, DeclaredSubscription>();
  /** The node ids of the locals a control binds. */
  private readonly boundLocals = new Set<string>();
  private readonly into = new Set<string>();
  private asks = false;
  /** The id of the root that says `chrome="none"`, when it does. */
  private readonly chromeless: string | null;
  private readonly colour: RegExp;
  /** The dependencies an agent blok declares itself, by key. */
  private readonly declared = new Map<string, DeclaredDependencies>();

  readonly header: BlokHeader;
  readonly scope: BlokCheckScope;
  readonly view: BlokView | null;

  constructor(header: BlokHeader, scope: BlokCheckScope, view: BlokView | null, resolved: ReadonlyMap<string, ResolvedLocal>) {
    this.header = header;
    this.scope = scope;
    this.view = view;
    this.kindName = header.kind;
    this.context = header.context;
    this.kind = kindIn(this.vocabulary.kinds[header.kind], header.context);
    this.mounted = scope.dependencies !== null;
    this.dependencies = new Map((scope.dependencies ?? []).map(dependency => [dependency.key, dependency]));
    this.resolved = resolved;
    this.chromeless = header.chrome === CHROME_NONE ? header.node : null;
    this.colour = colourPattern(this.vocabulary);
  }

  add(code: string, nodeId: string | null, written: DiagnosticFields = {}, propKey?: string): void {
    const fields =
      this.kindName === CUSTOM_KIND
        ? Object.fromEntries(Object.entries(written).map(([key, value]) => [key, typeof value === 'string' ? asWritten(value) : value]))
        : written;
    this.findings.push(finding(code, fields, {...(nodeId !== null ? {nodeId} : {}), ...(propKey !== undefined ? {propKey} : {})}));
  }

  /** Whether the kind reads the stored `root`: a custom blok's `agents` is stored `deps`. */
  private reads(root: string): boolean {
    return kindReads(this.kind, root);
  }

  /** Whether `dependency` (as stored) is declared in the blok's own tree: any of an agent blok, a `<key>__<name>` one of a custom blok. */
  private declares(dependency: string): boolean {
    return this.kindName === 'agent' || (this.kindName === CUSTOM_KIND && dependency.includes(REFERENCE_SEPARATOR));
  }

  private rootsText(): string {
    return [...this.kind.roots].sort().join(', ');
  }

  private notInKind(nodeId: string | null, path: string, root: string, propKey?: string): void {
    this.add('roots.not_in_kind', nodeId, {path, n: article(this.kindName), kind: this.kindName, root, roots: this.rootsText()}, propKey);
  }

  /* -- declarations -- */

  /**
   * The blok's own `<logo>`: a child of its `<Blok>`, one, in a blok that is no logo, and a fixed
   * drawing. What it draws is checked as a logo blok (`checkBlokTree`). The port of the spec's
   * `check_logo_declaration`.
   */
  checkLogoDeclaration(tree: BlokComponentNode): void {
    let own = 0;
    for (const [node, ancestors] of iterWithParents(tree)) {
      if (node.component !== LOGO_COMPONENT) continue;
      if (ancestors.length !== 1) {
        this.add('logo.misplaced', node.id);
        continue;
      }
      own += 1;
      if (own > 1) this.add('logo.twice', node.id);
      else if (this.header.context === LOGO) this.add('logo.in_logo', node.id);
      for (const [drawn] of iterWithParents(node)) {
        for (const prop of drawn.props ?? []) {
          if (prop.dynamic_value || prop.agent_call || prop.util_call) {
            this.add('logo.dynamic', drawn.id, {component: drawn.component, prop: prop.key});
          }
        }
      }
    }
  }

  checkDeclarations(tree: BlokComponentNode): void {
    const {vocabulary, header} = this;
    const kind = this.kindName;
    const row = vocabulary.kinds[kind];
    const contextName = spelledContext(header.context);
    if (!row.contexts.includes(header.context)) {
      this.add('context.kind', tree.id, {n: article(kind), kind, contexts: row.contexts.map(spelledContext).join(', '), context: contextName});
    }
    const kinds = this.scope.kinds ?? [];
    if (kinds.length && !kinds.includes(kind)) {
      this.add('kind.placement', tree.id, {n: article(kind), kind, m: article(kinds[0]), expected: kinds.join(' or '), where: this.scope.mount || 'here'});
    }
    if (header.chrome !== null && !vocabulary.blok.chrome.includes(header.context)) this.add('chrome.context', tree.id, {context: contextName});
    const allowed = vocabulary.blok.content[header.context];
    if (allowed) {
      const drawn = content(tree);
      if (drawn.length !== 1 || !allowed.includes(drawn[0].component)) {
        const found = drawn.map(node => (node.component === TEXT_NODE ? 'text' : `<${node.component}>`)).join(', ') || 'nothing';
        this.add('blok.content', tree.id, {context: contextName, expected: allowed.map(name => `one <${name}>`).join(' or '), found});
      }
    }
    this.checkDependencies(tree);
    this.checkLocalPositions(tree);
    this.checkQueries(tree);
    this.checkLogoDeclaration(tree);
    for (const [name, sites] of intoSites(tree)) {
      this.into.add(name);
      if (vocabulary.reserved.has(name)) this.add('roots.reserved', sites[0].site, {name});
      if (sites.length > 1) this.add('into.twice', sites[1].site, {name, first: sites[0].site, second: sites[1].site});
    }
  }

  /**
   * Each `<local>` reads, comes first among its parent's children, inside an
   * element that takes children, in a kind that has locals; a persisted one
   * inside a keyless foreach is a warning.
   */
  private checkLocalPositions(tree: BlokComponentNode): void {
    for (const [node, ancestors] of iterWithParents(tree)) {
      const parent = ancestors.length ? ancestors[ancestors.length - 1] : null;
      if (node.component === VAR_COMPONENT && (parent === null || (parent.component !== QUERY_COMPONENT && parent.component !== SUBSCRIPTION_COMPONENT))) {
        this.add('query.declaration', node.id, {component: 'var', problem: 'belongs inside a <query> or <subscription>'});
      }
      if (node.component === LET_COMPONENT) {
        this.checkLetPosition(node, parent);
        continue;
      }
      if (node.component !== LOCAL_COMPONENT) continue;
      const name = localName(node) ?? '?';
      const problem = localProblem(node);
      if (problem !== null) {
        this.findings.push(problem);
        continue;
      }
      if (!this.kind.locals) this.notInKind(node.id, `<local name='${name}'>`, 'locals');
      if (this.vocabulary.reserved.has(name)) this.add('roots.reserved', node.id, {name});
      if (parent === null) {
        this.add('local.position', node.id, {name, problem: "is a blok's root; a blok is a <Blok>"});
        continue;
      }
      const siblings = parent.children ?? [];
      const other = siblings
        .slice(0, siblings.indexOf(node))
        .find(sibling => sibling.component !== LOCAL_COMPONENT && sibling.component !== LET_COMPONENT);
      if (other) {
        const shown = other.component === TEXT_NODE ? 'text' : `<${other.component}>`;
        this.add('local.position', node.id, {name, problem: `comes after ${shown} (${other.id}); locals come first among their parent's children`});
      }
      if ([QUERY_COMPONENT, SUBSCRIPTION_COMPONENT, LOCAL_COMPONENT, VAR_COMPONENT].includes(parent.component)) {
        this.add('local.position', node.id, {name, problem: `is inside <${parent.component}>, which declares, and draws nothing`});
      } else if (this.view) {
        const spec = this.view.components.get(parent.component);
        if (spec && !spec.acceptsChildren) this.add('local.position', node.id, {name, problem: `is inside <${parent.component}>, which takes no children`});
      }
      const resolved = this.resolved.get(node.id);
      if (!resolved) continue;
      if (resolved.likeProblem !== null) {
        const like = node.props?.find(prop => prop.key === LIKE_PROP)?.static_value ?? null;
        this.add('local.like', node.id, {name, like, problem: resolved.likeProblem});
      }
      this.checkLocalDefault(node.id, resolved.local);
      if (resolved.local.persist) {
        const loop = [...ancestors].reverse().find(ancestor => ancestor.component === FOREACH);
        if (loop && !(loop.props ?? []).some(prop => prop.key === FOREACH_KEY)) this.add('local.persist_id', node.id, {name});
      }
    }
  }

  /**
   * A `<dependencies>` is a child of an agent or custom blok's `<Blok>`, keyed once, and
   * names an action that has dependencies: one of the app's own, or of a bound agent (custom).
   */
  private checkDependencies(tree: BlokComponentNode): void {
    for (const [node, ancestors] of iterWithParents(tree)) {
      if (node.component !== DEPENDENCIES_COMPONENT) continue;
      const literal = (name: string): unknown => node.props?.find(prop => prop.key === name)?.static_value;
      const key = literal('key');
      if (ancestors.length !== 1 || (this.kindName !== 'agent' && this.kindName !== CUSTOM_KIND)) {
        const at = ancestors.length > 1 ? ancestors[ancestors.length - 1].id : `a${article(this.kindName)} ${this.kindName} blok`;
        this.add('dependencies.position', node.id, {key: typeof key === 'string' ? key : '?', at});
        continue;
      }
      if (typeof key !== 'string' || !LOCAL_NAME.test(key)) {
        this.add('dependencies.key', node.id, {node: node.id, problem: 'has no plain key'});
        continue;
      }
      if (key === 'self' || this.declared.has(key)) {
        const problem = key === 'self' ? "is keyed self, which is the blok's own agent" : `declares '${key}' a second time`;
        this.add('dependencies.key', node.id, {node: node.id, problem});
        continue;
      }
      const like = literal(LIKE_PROP);
      const declared: DeclaredDependencies = {key, node: node.id, like: typeof like === 'string' ? like : null};
      this.declared.set(key, declared);
      const workflows = this.scope.workflows ?? null;
      const owner = dependenciesOwner(declared);
      if (this.kindName === CUSTOM_KIND) {
        if (owner === null || owner === 'self') {
          this.add('dependencies.like', node.id, {key, like: declared.like ?? '', problem: 'is not agents.<name>.<action>'});
        } else if (this.mounted && !this.dependencies.has(owner)) {
          this.add('dependencies.like', node.id, {key, like: declared.like ?? '', problem: `names the agent '${owner}', which the blok is not bound to`});
        }
      } else if (owner !== 'self') {
        this.add('dependencies.like', node.id, {key, like: declared.like ?? '', problem: 'is not self.<action>'});
      } else if (workflows !== null) {
        const borrowed = borrowedDependencies(declared, workflows);
        if (typeof borrowed === 'string') this.add('dependencies.like', node.id, {key, like: declared.like ?? '', problem: borrowed});
      }
    }
  }

  /**
   * Whether the dependencies declared as `key` are known here: its action is
   * one of the app's, so what is read through it is held to that action's dependencies.
   */
  private typed(key: string): boolean {
    const declared = this.declared.get(key);
    const workflows = this.scope.workflows ?? null;
    // A bound agent's actions are known only where the blok runs.
    if (declared === undefined || dependenciesOwner(declared) !== 'self' || workflows === null) return false;
    return typeof borrowedDependencies(declared, workflows) !== 'string';
  }

  /**
   * Whether `dependency` (stored `<key>__<name>`) is none this blok
   * declares: such dependencies are the ones in its own tree, mounted or not.
   */
  private undeclared(dependency: string): boolean {
    if (!this.declares(dependency) || dependency === 'self') return false;
    const split = splitReference(dependency);
    if (split === null || !this.declared.has(split[0])) return true;
    return this.typed(split[0]) && split[1] !== OPTIONS_SEGMENT && !this.dependencies.has(dependency);
  }

  /** `<key>.options.<dependency>`: the agents that fit it, each `{id, name, connected, picked}`. */
  private options(key: string, rest: readonly string[], path: string, nodeId: string, propKey: string | undefined): Match {
    if (!rest.length) {
      this.add('roots.whole', nodeId, {path, root: `${key}.${OPTIONS_SEGMENT}`}, propKey);
      return null;
    }
    if (this.typed(key) && !this.dependencies.has(referenceKey(key, rest[0]))) {
      this.add('deps.unknown', nodeId, {path, key: `${key}.${rest[0]}`, keys: this.dependencyKnown(key), hint: dependencyHint(key, this.kindName)}, propKey);
      return null;
    }
    const listed: BlokPortMatch = {key: rest[0], kind: 'LIST', children: [{key: ITEM, kind: 'DICT', children: OPTION_FIELDS}]};
    return this.descend(listed, rest.slice(1), path, nodeId, propKey);
  }

  /** `<key>.pick(<dependency>: <agent id>)`: declared dependencies, and dependencies of them. */
  private checkPick(call: BlokUtilCall, where: Where): void {
    const named = (call.arguments ?? []).find(argument => argument.key === 'key');
    const picks = (call.arguments ?? []).find(argument => argument.key === 'picks');
    const key = named?.value_literal;
    if (typeof key !== 'string' || !this.declared.has(key)) {
      const shown = typeof key === 'string' ? key : '?';
      this.add('deps.unknown', where.node.id, {path: `${shown}.${PICK_VERB}(...)`, key: shown, keys: this.dependencyKnown(shown), hint: dependencyHint(shown, this.kindName)}, where.key);
      return;
    }
    if (!this.typed(key)) return;
    for (const pick of picks?.value_dict ?? []) {
      if (pick.key != null && !this.dependencies.has(referenceKey(key, pick.key))) {
        this.add('deps.unknown', where.node.id, {path: `${key}.${PICK_VERB}(...)`, key: `${key}.${pick.key}`, keys: this.dependencyKnown(key), hint: dependencyHint(key, this.kindName)}, where.key);
      }
    }
  }

  /** `<deppicker key="cells" />` or `key="cells.microscope"`: declared dependencies. */
  private checkPicker(node: BlokComponentNode): void {
    const written = node.props?.find(prop => prop.key === 'key')?.static_value;
    if (typeof written !== 'string') return; // catalog.props says a key is needed
    const dot = written.indexOf('.');
    const key = dot < 0 ? written : written.slice(0, dot);
    const name = dot < 0 ? '' : written.slice(dot + 1);
    const known = this.declared.has(key) && (!name || !this.typed(key) || this.dependencies.has(referenceKey(key, name)));
    if (!known) {
      this.add('deps.unknown', node.id, {path: `${node.component}.key`, key: written, keys: this.dependencyKnown(key), hint: dependencyHint(key, this.kindName)}, 'key');
    }
  }

  /** `with <key>`: dependencies the blok declares, of the action that is called. */
  private checkWith(call: BlokAgentCall, where: Where): void {
    const given = call.given ?? '';
    const action = actionKeyFor(call);
    const declared = this.declared.get(given);
    if (!declared) {
      const keys = [...this.declared.keys()].sort().join(', ') || 'none';
      this.add('deps.unknown', where.node.id, {path: `with ${given}`, key: given, keys, hint: dependencyHint(given, this.kindName)}, where.key);
      return;
    }
    const target = dependenciesTarget(declared);
    const of = dependenciesAction(declared);
    if (target !== null && (target[0] !== call.dependency || target[1] !== action)) this.add('with.mismatch', where.node.id, {path: whereText(where), key: given, action, of}, where.key);
  }

  /** What `key` may read through, for a message: the dependencies declared under it, else the keys the blok declares. */
  private dependencyKnown(key: string): string {
    if (this.kindName !== 'agent' && !this.declared.has(key)) return [...this.dependencies.keys()].sort().join(', ') || 'none';
    if (this.declared.has(key) && this.typed(key)) {
      const prefix = `${key}${REFERENCE_SEPARATOR}`;
      const names = [...this.dependencies.keys()].filter(name => name.startsWith(prefix)).map(name => `${key}.${name.slice(prefix.length)}`);
      return names.sort().join(', ') || 'none';
    }
    return [...this.declared.keys()].sort().join(', ') || 'none';
  }

  /** Queries and subscriptions are children of the `<Blok>`, each declared once and readable. */
  private checkQueries(tree: BlokComponentNode): void {
    const first = new Map<string, string>();
    for (const [node, ancestors] of iterWithParents(tree)) {
      if (node.component !== QUERY_COMPONENT && node.component !== SUBSCRIPTION_COMPONENT) continue;
      const named = node.props?.find(prop => prop.key === 'name')?.static_value;
      const name = typeof named === 'string' ? named : '?';
      if (ancestors.length !== 1) {
        const at = ancestors.length ? ancestors[ancestors.length - 1].id : 'the root';
        this.add('query.position', node.id, {component: node.component, name, at});
      }
      const problem = declarationProblem(node);
      if (problem !== null) {
        this.findings.push(problem);
        continue;
      }
      const key = `${node.component}\u0000${name}`;
      const seen = first.get(key);
      if (seen !== undefined) this.add('query.duplicate', node.id, {what: node.component, name, first: seen, second: node.id});
      else first.set(key, node.id);
    }
    this.queries = new Map(declaredQueries(tree).map(query => [query.key, query]));
    this.subscriptions = new Map(declaredSubscriptions(tree).map(subscription => [subscription.key, subscription]));
    const declared: Array<[string, DeclaredQuery | DeclaredSubscription]> = [
      ...[...this.queries.values()].map(query => ['query', query] as [string, DeclaredQuery]),
      ...[...this.subscriptions.values()].map(subscription => ['subscription', subscription] as [string, DeclaredSubscription]),
    ];
    for (const [what, each] of declared) {
      const at = `${what === 'query' ? 'queries' : 'subscriptions'}.${each.key}`;
      if (!LOCAL_NAME.test(each.key)) this.add('manifest.name', at, {what, key: each.key});
      if (this.vocabulary.reserved.has(each.key)) this.add('roots.reserved', at, {name: each.key});
      const operation = operationKeyword(each.document);
      if (operation === 'mutation') {
        this.add('query.read_only', at, {kind: what, name: each.key, problem: 'is a mutation: a blok reads, and writes only through a task'});
      } else if (operation !== what) {
        this.add('query.kind', at, {kind: what, name: each.key, operation: operation || 'document without an operation'});
      }
    }
    for (const query of this.queries.values()) {
      if (query.more != null && !FIELD_PATH.test(query.more)) {
        this.add('query.more', `queries.${query.key}`, {name: query.key, more: query.more, problem: 'is not a field path into its data (positions, images.items)'});
      }
    }
    if (this.kindName === 'action' && this.context === LOGO && this.dependencies.size) this.add('manifest.action_logo', this.header.node);
    for (const subscription of this.subscriptions.values()) {
      if (subscription.history != null && !this.queries.has(subscription.history)) {
        this.add('query.history', `subscriptions.${subscription.key}`, {name: subscription.key, history: subscription.history});
      }
    }
  }

  /** A local's default fits its port: a number for a number, a list for a list, one of its choices. */
  private checkLocalDefault(nodeId: string, local: ResolvedBlokLocal): void {
    if (local.kind === LOCAL_ANY) return;
    if (!valueFitsPort(local.default, local)) {
      this.add('local.default', nodeId, {name: local.key, default: local.default, kind: local.kind});
    }
  }

  /** The port a path into a local names (the local, or a field of it), or null when its shape does not say (an ANY local). */
  private localPort(binding: LocalBinding, path: string): BlokScopeLocalPort | null {
    const rest = path.split('.').slice(1);
    let port: BlokScopeLocalPort | null = binding.port.kind !== LOCAL_ANY ? binding.port : null;
    for (const part of rest) {
      if (port === null) return null;
      const children: readonly BlokScopeLocalPort[] = port.children ?? [];
      let child = children.find(candidate => candidate.key === part) ?? null;
      if (!child && children.length === 1 && children[0].key === ITEM) child = children[0];
      port = child;
    }
    return port;
  }

  finish(): void {
    for (const [nodeId, resolved] of this.resolved) {
      if (resolved.local.persist && !this.boundLocals.has(nodeId)) this.add('local.unused_persist', nodeId, {name: resolved.local.key});
    }
    if (this.chromeless !== null && this.kind.roots.includes('task') && !this.asks) this.add('chrome.no_ask', this.chromeless);
  }

  /* -- the walk -- */

  walk(tree: BlokComponentNode): void {
    const scope = new Map<string, Binding>();
    for (const [name, sites] of intoSites(tree)) scope.set(name, this.bindInto(sites[0].call));
    this.walkNode(tree, scope, [], false);
  }

  private walkNode(node: BlokComponentNode, scope: Scope, ancestors: readonly BlokComponentNode[], inError: boolean): void {
    this.visitComponent(node, ancestors, scope);
    const inner = new Map(scope);
    const declared = foreachLet(node);
    if (declared !== null) {
      const items = node.props?.find(prop => prop.key === FOREACH_ITEMS) ?? null;
      inner.set(declared, this.bindLet(declared, items, {node, key: FOREACH_ITEMS, callback: false, inError}, scope));
    }
    const index = foreachIndex(node);
    if (index !== null) inner.set(index, this.bindIndex(index, {node, key: FOREACH_INDEX, callback: false, inError}, new Map(inner)));
    for (const prop of node.props ?? []) {
      // A foreach reads its items outside the loop, its key inside it.
      const propScope = declared !== null && prop.key === FOREACH_ITEMS ? scope : inner;
      this.walkProp(node, prop, propScope, inError);
    }
    const inSlot = inError || (node.component === ERROR_SLOT && ancestors.length > 0 && ancestors[ancestors.length - 1].component === SUSPENSE);
    // Every local and let of a node is bound before any of its children is walked, in order: a
    // second local of one name sees the first, and a let reads what is declared above it only.
    const children = node.children ?? [];
    for (const child of children) {
      const name = localDeclared(child);
      if (name !== null) {
        inner.set(name, this.bindLocal(name, child, new Map(inner)));
        continue;
      }
      const named = letName(child);
      if (named !== null) {
        const value = letValue(child);
        if (value) this.walkProp(child, value, new Map(inner), inSlot);
        inner.set(named, this.bindValue(named, child, new Map(inner)));
      }
    }
    for (const child of children) {
      // A blok's own <logo> draws nothing in it and reads nothing: it is checked as a logo blok
      // of its own (`blokLogoTree`), never as part of the blok it stands for. A let's value was
      // walked where it is declared.
      if (child.component === LOGO_COMPONENT || child.component === LET_COMPONENT) continue;
      this.walkNode(child, inner, [...ancestors, node], inSlot);
    }
  }

  private walkProp(node: BlokComponentNode, prop: BlokComponentProp, scope: Scope, inError: boolean): void {
    const where: Where = {node, key: prop.key, callback: isCallbackValue(prop), inError};
    const path = prop.dynamic_value?.path;
    if (path != null) this.checkValueType(where, path, this.resolve(path, where, scope, whereText(where)));
    if (prop.agent_call) {
      this.visitAgentCall(prop.agent_call, where, scope);
      prop.agent_call.arguments?.forEach(argument => this.walkArgument(argument, scope, where));
    }
    if (prop.util_call) this.walkUtil(prop.util_call, scope, where, true);
  }

  private walkUtil(call: BlokUtilCall, scope: Scope, where: Where, top: boolean): void {
    this.visitUtilCall(call, where, top, scope);
    call.arguments?.forEach(argument => this.walkArgument(argument, scope, where));
  }

  private walkArgument(argument: BlokActionArgument, scope: Scope, where: Where): void {
    if (argument.value_path != null) this.resolve(argument.value_path, where, scope, whereText(where));
    if (argument.agent_call) {
      this.visitAgentCall(argument.agent_call, where, scope);
      argument.agent_call.arguments?.forEach(nested => this.walkArgument(nested, scope, where));
    }
    if (argument.util_call) this.walkUtil(argument.util_call, scope, where, false);
    [...(argument.value_list ?? []), ...(argument.value_dict ?? [])].forEach(nested => this.walkArgument(nested, scope, where));
  }

  /* -- components and props -- */

  private visitComponent(node: BlokComponentNode, ancestors: readonly BlokComponentNode[], scope: Scope): void {
    const spec = this.view?.components.get(node.component);
    if (this.view && !spec) {
      const foreign = this.view.foreign.get(node.component);
      if (foreign !== undefined) {
        this.add('catalog.target', node.id, {component: node.component, catalog: foreign, target: this.view.target ?? this.view.label});
      } else if (this.view.complete) {
        this.add('catalog.unknown_component', node.id, {component: node.component, catalogs: this.view.label});
      }
    }
    if (spec) this.checkCatalog(node, spec, ancestors);
    this.checkHostPart(node, ancestors);
    if (node.component === PICKER_COMPONENT) this.checkPicker(node);
    if (!isDeclaration(node)) this.checkTiming(node);
    if (this.context === LOGO) this.checkTints(node);
    for (const prop of node.props ?? []) this.checkProp(node, prop, spec, scope);
  }

  /** A tint is a literal colour beside its paint's pen, which is what remains without it. */
  private checkTints(node: BlokComponentNode): void {
    const props = node.props ?? [];
    for (const [paint, key] of Object.entries(this.vocabulary.theme.logoTintProps)) {
      const tint = props.find(prop => prop.key === key);
      if (!tint) continue;
      const pen = props.find(prop => prop.key === paint);
      const drawn = pen?.static_value;
      const isPen = pen !== undefined && (drawn === undefined || drawn === null || (typeof drawn === 'string' && drawn.trim() !== 'none' && this.vocabulary.theme.logoPens.includes(drawn.trim())));
      if (!isPen) {
        this.add('palette.tint_alone', node.id, {component: node.component, prop: key, paint}, key);
      }
      const value = tint.static_value;
      if (typeof value === 'string' && this.vocabulary.theme.logoTintPattern.test(value.trim())) continue;
      this.add('palette.logo_tint', node.id, {component: node.component, prop: key, value: typeof value === 'string' ? value : what(tint)}, key);
    }
  }

  /** `debounce` / `throttle`: literal milliseconds (`debounce="blur"` too), one of them. */
  private checkTiming(node: BlokComponentNode): void {
    const given = (node.props ?? []).filter(prop => TIMING_PROPS.includes(prop.key));
    for (const prop of given) {
      const value = prop.static_value;
      const blur = prop.key === DEBOUNCE_PROP;
      const fits =
        prop.dynamic_value == null &&
        prop.util_call == null &&
        prop.agent_call == null &&
        ((typeof value === 'number' && value >= 0) || (blur && value === BLUR));
      if (!fits) this.add('timing.value', node.id, {key: prop.key, component: node.component, blur: blur ? ', or "blur"' : ''}, prop.key);
    }
    if (new Set(given.map(prop => prop.key)).size === TIMING_PROPS.length) this.add('timing.both', node.id, {component: node.component});
  }

  private checkCatalog(node: BlokComponentNode, spec: SpecComponent, ancestors: readonly BlokComponentNode[]): void {
    const view = this.view;
    if (!view) return;
    const texts = (node.children ?? []).filter(child => child.component === TEXT_NODE);
    const elements = (node.children ?? []).filter(child => child.component !== TEXT_NODE && !isDeclaration(child)).length;
    if (elements && !spec.acceptsChildren) this.add('catalog.children', node.id, {component: node.component});
    if (texts.length) {
      // Text is a child like any other; what takes it is the catalog's to say.
      const textProp = spec.textProp;
      if (textProp === null && !spec.acceptsChildren) {
        this.add('catalog.text', node.id, {component: node.component, detail: 'takes no text'});
      } else if (textProp !== null && (node.props ?? []).some(prop => prop.key === textProp)) {
        this.add('catalog.text', node.id, {component: node.component, detail: `sets ${textProp} as an attribute and as its text`});
      } else if (textProp !== null && !spec.acceptsChildren && (elements || texts.length > 1)) {
        this.add('catalog.text', node.id, {component: node.component, detail: `takes one run of text as its ${textProp}, and no elements beside it`});
      }
    }
    const present = new Set((node.props ?? []).map(prop => prop.key));
    const known = new Set([...spec.props.map(prop => prop.key), WHEN_PROP, ...TIMING_PROPS]);
    const unknown = [...present].filter(key => !known.has(key)).sort();
    if (unknown.length && !spec.openProps) this.add('catalog.props', node.id, {component: node.component, detail: `has no props [${unknown.map(pythonRepr).join(', ')}]`});
    const missing = spec.props.filter(prop => prop.required && !present.has(prop.key)).map(prop => prop.key).sort();
    if (missing.length) this.add('catalog.props', node.id, {component: node.component, detail: `requires props [${missing.map(pythonRepr).join(', ')}]`});
    let context = PANEL;
    for (const ancestor of ancestors) {
      const above = view.components.get(ancestor.component);
      if (above && !above.inheritsContext) context = above.childrenContext ?? above.context;
    }
    if (!spec.inheritsContext && spec.context !== context) {
      this.add('catalog.placement', node.id, {
        component: node.component,
        detail: `is a ${spec.context.toLowerCase()} component, not one of the ${context.toLowerCase()} context`,
      });
    }
    const names = new Set(ancestors.map(ancestor => ancestor.component));
    if (spec.downstreamOf.length && !spec.downstreamOf.some(name => names.has(name))) {
      this.add('catalog.placement', node.id, {component: node.component, detail: `must be inside one of [${[...spec.downstreamOf].sort().map(pythonRepr).join(', ')}]`});
    }
    const forbidden = spec.notDownstreamOf.filter(name => names.has(name)).sort();
    if (forbidden.length) {
      this.add('catalog.placement', node.id, {component: node.component, detail: `must not be inside [${forbidden.map(pythonRepr).join(', ')}]`});
    }
    if (spec.kinds.length && !spec.kinds.includes(this.kindName)) {
      this.add('catalog.kind', node.id, {component: node.component, kinds: spec.kinds.join(' and '), n: article(this.kindName), kind: this.kindName});
    }
  }

  /**
   * What the language itself says of the host's parts, whatever catalog draws
   * them: a part placed anywhere claims its slot (a blok without chrome
   * leaves the asks to itself: `finish`).
   */
  private checkHostPart(node: BlokComponentNode, ancestors: readonly BlokComponentNode[]): void {
    if (node.component === ASK_COMPONENT) this.asks = true;
    if (this.vocabulary.hostParts.includes(node.component)) {
      const inside = [...ancestors].reverse().find(ancestor => CONDITIONAL_COMPONENTS.has(ancestor.component));
      if (inside) this.add('part.conditional', node.id, {component: node.component, inside: inside.component});
    }
  }

  /** A ``Placed dep`` or ``Route through`` names dependencies of the blok, written out as keys. */
  private checkDependencyKeys(node: BlokComponentNode, prop: BlokComponentProp): void {
    // catalog.kind says it: a Space and its parts belong to an action's own blok. Unmounted, its keys are taken as written.
    if (!RUN_KINDS.includes(this.kindName) || !this.mounted) return;
    const path = `${node.component}.${prop.key}`;
    const value = prop.static_value;
    const keys = typeof value === 'string' ? [value] : Array.isArray(value) ? value.filter((key): key is string => typeof key === 'string') : [];
    for (const key of keys) {
      if (!this.dependencies.has(key)) {
        this.add(
          'deps.unknown',
          node.id,
          {path, key, keys: [...this.dependencies.keys()].sort().join(', ') || 'none', hint: dependencyHint(key, this.kindName)},
          prop.key,
        );
      }
    }
  }

  private checkProp(node: BlokComponentNode, prop: BlokComponentProp, spec: SpecComponent | undefined, scope: Scope): void {
    const {vocabulary} = this;
    const propSpec = spec?.props.find(candidate => candidate.key === prop.key);
    const holds = isCallbackValue(prop);
    const hasValue =
      prop.static_value != null || prop.dynamic_value != null || prop.util_call != null || prop.agent_call != null;
    // An open component's own prop: a callback by its name alone.
    if (!propSpec && spec?.openProps) {
      const callback = isOpenEvent(prop.key);
      if (callback && hasValue && !holds) {
        this.add('callback.unbound', node.id, {key: prop.key, component: node.component}, prop.key);
      } else if (!callback && holds) {
        this.add('callback.not_callback', node.id, {key: prop.key, component: node.component, what: what(prop)}, prop.key);
      }
    }
    if (propSpec) {
      const kind = propSpec.port.kind;
      if (kind === CALLBACK && hasValue && !holds) {
        this.add('callback.unbound', node.id, {key: prop.key, component: node.component}, prop.key);
      } else if (kind !== CALLBACK && holds) {
        this.add('callback.not_callback', node.id, {key: prop.key, component: node.component, what: what(prop)}, prop.key);
      }
      if (prop.static_value != null && prop.key !== BIND_PROP && !CATALOG_ONLY_KINDS.has(kind ?? '')) this.checkLiteral(node, prop, propSpec.port);
      if (kind === ASSET) {
        const parts = (prop.dynamic_value?.path ?? '').split('.');
        const agent = parts[0] === 'self' ? parts.slice(1) : parts[0] === 'deps' ? parts.slice(2) : [];
        if (agent.length !== 2 || agent[0] !== vocabulary.agentSegments.assets) {
          this.add('catalog.asset', node.id, {key: prop.key, component: node.component}, prop.key);
        }
      }
    }
    // `task.answer(...)`, `task.cancel()` and their kin act on the task the blok is about.
    const effect = prop.util_call?.operation;
    if (effect !== undefined && vocabulary.functions.get(effect)?.taskOperation && !this.kind.roots.includes('task')) {
      this.notInKind(node.id, effect, 'task', prop.key);
    }
    // An effect that is a root's own (port.set) belongs to the kinds that read that root.
    const needs = effect === undefined ? null : (vocabulary.functions.get(effect)?.needs ?? null);
    if (effect !== undefined && needs !== null && !this.reads(needs)) {
      this.notInKind(node.id, effect, needs, prop.key);
    }
    if (prop.key === BIND_PROP) {
      const path = prop.dynamic_value?.path ?? null;
      if (path === null) {
        this.add('local.bind', node.id, {what: what(prop)}, prop.key);
      } else {
        const root = path.split('.')[0];
        const binding = scope.get(root);
        if (root === PORT_ROOT && !scope.has(root) && this.kind.roots.includes(PORT_ROOT)) {
          // The one thing besides a local a control writes: the value of the port a port blok
          // stands for (and what is below it), never what the form says of it.
          if (path.split('.')[1] !== PORT_VALUE_FIELD) this.add('port.bind', node.id, {path}, prop.key);
        } else if (!isLocalBinding(binding)) this.add('local.unknown', node.id, {path, root}, prop.key);
        else {
          this.boundLocals.add(binding.node);
          if (propSpec) this.checkBindKind(node, bindingWrites(propSpec.port), binding, path);
        }
      }
    }
    if (prop.util_call?.operation === START_EFFECT && this.kindName !== ASSIGN_KIND) {
      this.add('assign.kind', node.id, {what: 'assign.start()', n: article(this.kindName), kind: this.kindName}, prop.key);
    }
    if (DEPENDENCY_KEY_PROPS.has(`${node.component}.${prop.key}`)) this.checkDependencyKeys(node, prop);
    if (node.component === TOAST_COMPONENT && prop.key === TOAST_TASK_PROP) {
      const path = prop.dynamic_value?.path ?? null;
      if (path === null || (path !== 'task' && !this.into.has(path))) this.add('toast.task', node.id, {what: path ?? what(prop)}, prop.key);
    }
    if (typeof prop.static_value === 'string') {
      if (prop.key === CLASS_NAME) this.checkClasses(prop.static_value, node.id, prop.key);
      if (this.context === LOGO && vocabulary.theme.logoPaintProps.includes(prop.key)) this.checkPaint(node, prop.key, prop.static_value);
      if (spec?.context === SCENE && vocabulary.theme.scenePaintProps.includes(prop.key)) this.checkSceneColour(node, prop.key, prop.static_value);
    }
    if (prop.key === CLASS_NAME && prop.util_call) {
      for (const literal of classLiterals(prop.util_call)) this.checkClasses(literal, node.id, prop.key);
    }
  }

  /** The local a control writes takes what the control writes (`Slider`: FLOAT or INT). */
  private checkBindKind(node: BlokComponentNode, writes: SpecPort, binding: LocalBinding, path: string): void {
    const local = localSpecPort(this.localPort(binding, path));
    const {bindKinds} = this.vocabulary.locals;
    if (fitOk(bindingFits(local, writes, bindKinds))) return;
    const allowed = bindKinds[writes.kind ?? ''];
    this.add(
      'local.bind_kind',
      node.id,
      {
        key: BIND_PROP,
        component: node.component,
        prop_kind: portSummary(writes),
        path,
        kind: portSummary(local),
        kinds: allowed ? [...allowed].sort().join(', ') : portSummary(writes),
      },
      BIND_PROP,
    );
  }

  /** A literal fits the prop's port: its kind (`fullWidth="true"` is a string), then its choices. */
  private checkLiteral(node: BlokComponentNode, prop: BlokComponentProp, target: SpecPort): void {
    const value = prop.static_value;
    const literal = literalPort(value);
    const kindOnly: SpecPort = {kind: literal.kind, ...(literal.nullable ? {nullable: true} : {})};
    const kindFit = fits(kindOnly, target);
    if (fitOk(kindFit)) {
      if (!fitOk(fits(literal, target)) && target.choices) {
        this.add(
          'catalog.value',
          node.id,
          {component: node.component, key: prop.key, value: value as string, values: target.choices.map(choice => String(choice.value)).join(', ')},
          prop.key,
        );
      }
      return;
    }
    if (typeof value === 'string' && target.kind !== null && LITERAL_KINDS.includes(target.kind)) {
      this.add(
        'props.literal_type',
        node.id,
        {component: node.component, key: prop.key, value, kind: target.kind, hint: literalHint(prop.key, value, target.kind)},
        prop.key,
      );
      return;
    }
    this.add(
      'props.type',
      node.id,
      {component: node.component, key: prop.key, value: pythonRepr(value), expected: portSummary(target), reason: kindFit.reason ?? ''},
      prop.key,
    );
  }

  /** A path that is a prop's whole value holds what the prop takes. */
  private checkValueType(where: Where, path: string, match: Match): void {
    const propSpec = this.view?.components.get(where.node.component)?.props.find(candidate => candidate.key === where.key);
    if (!propSpec || match === null || where.key === BIND_PROP || CATALOG_ONLY_KINDS.has(propSpec.port.kind ?? '')) return;
    const fit = fits(matchPort(match), propSpec.port);
    if (fit.status === 'mismatch') {
      this.add(
        'props.type',
        where.node.id,
        {component: where.node.component, key: where.key, value: path, expected: portSummary(propSpec.port), reason: fit.reason ?? ''},
        where.key,
      );
    }
  }

  private checkClasses(classes: string, owner: string, propKey: string): void {
    const hints = this.vocabulary.theme.paletteRoleHints;
    for (const token of classes.split(/\s+/).filter(Boolean)) {
      const base = (token.split(':').pop() ?? token).replace(/^!+/, '');
      const match = this.colour.exec(base);
      if (match?.groups) {
        const role = hints[match.groups.colour] ?? 'primary';
        this.add('palette.raw_colour', owner, {token, suggestion: `${match.groups.utility}-${role}`}, propKey);
        continue;
      }
      const arbitrary = ARBITRARY_COLOUR.exec(base);
      if (arbitrary?.groups) {
        this.add(
          'palette.raw_colour',
          owner,
          {token, suggestion: `${arbitrary.groups.utility}-<role> (${this.vocabulary.theme.colourRoles.slice(0, 6).join(', ')}, ...)`},
          propKey,
        );
        continue;
      }
      // A colour that is no role is told as that; anything else outside the portable subset as this.
      const unportable = unportableClass(token, this.vocabulary);
      if (unportable !== null) this.add('class.not_portable', owner, {token, what: unportable}, propKey);
    }
  }

  private checkPaint(node: BlokComponentNode, key: string, value: string): void {
    const paint = value.trim();
    if (this.vocabulary.theme.logoPens.includes(paint) || (paint.startsWith('url(#') && paint.endsWith(')'))) return;
    this.add('palette.logo_paint', node.id, {component: node.component, prop: key, value, pens: this.vocabulary.theme.logoPens.join('|')}, key);
  }

  /** A scene paints with the theme's colour roles, resolved by the renderer against the viewer's brand. */
  private checkSceneColour(node: BlokComponentNode, key: string, value: string): void {
    const roles = this.vocabulary.theme.colourRoles;
    if (roles.includes(value.trim())) return;
    this.add('palette.scene_colour', node.id, {component: node.component, prop: key, value, roles: roles.join(', ')}, key);
  }

  /* -- calls -- */

  private visitAgentCall(call: BlokAgentCall, where: Where, scope: Scope): void {
    const owner = whereText(where);
    const action = actionKeyFor(call);
    if (!this.kind.calls) {
      const called = call.dependency === 'self' ? `self.${action}(...)` : `deps.${call.dependency}.${action}(...)`;
      this.add('calls.not_in_kind', where.node.id, {path: called, n: article(this.kindName), kind: this.kindName}, where.key);
      return;
    }
    if (call.dependency === 'self') {
      if (!this.kind.roots.includes('self')) {
        this.notInKind(where.node.id, `self.${action}(...)`, 'self', where.key);
        return;
      }
    } else if (!this.reads('deps')) {
      this.notInKind(where.node.id, `deps.${call.dependency}.${action}(...)`, 'deps', where.key);
      return;
    }
    if (call.given != null) this.checkWith(call, where);
    const dependency = this.undeclared(call.dependency) ? undefined : this.dependencies.get(call.dependency);
    if (!dependency) {
      const agent = this.declares(call.dependency);
      if (call.dependency !== 'self' && (agent ? this.undeclared(call.dependency) : this.mounted)) {
        // One the blok does not declare itself is the mount's, taken as it is keyed.
        const written = agent ? (splitReference(call.dependency)?.[0] ?? call.dependency) : call.dependency;
        const key = agent ? call.dependency.split(REFERENCE_SEPARATOR).join('.') : call.dependency;
        const keys = agent ? this.dependencyKnown(written) : [...this.dependencies.keys()].sort().join(', ') || 'none';
        this.add(
          'deps.unknown',
          where.node.id,
          {path: owner, key, keys, hint: dependencyHint(written, this.kindName)},
          where.key,
        );
      }
      return;
    }
    const actions = dependency.action_dependencies;
    if (actions != null && !actions.some(demand => demand.key === action)) {
      this.add(
        'deps.unknown_action',
        where.node.id,
        {path: owner, key: call.dependency, action, actions: actions.map(demand => demand.key).sort().join(', ') || 'none'},
        where.key,
      );
      return;
    }
    const demand = (actions ?? []).find(each => each.key === action)?.demand;
    if (demand?.arg_matches?.length) this.checkArgKinds(call, demand.arg_matches, where, scope);
  }

  /** A local passed whole to a task call fits the action's arg port (`arg_kinds`). */
  private checkArgKinds(call: BlokAgentCall, matches: readonly BlokPortMatch[], where: Where, scope: Scope): void {
    const ports = new Map(matches.flatMap(match => (match.key != null ? [[match.key, match] as const] : [])));
    const name = call.dependency === 'self' ? `self.${call.operation}` : `deps.${call.dependency}.${call.operation}`;
    for (const argument of call.arguments ?? []) {
      const path = argument.value_path;
      const match = ports.get(argument.key ?? '');
      if (path == null || !match || match.kind == null) continue;
      const binding = scope.get(path.split('.')[0]);
      if (!isLocalBinding(binding)) continue;
      const port = this.localPort(binding, path);
      if (port === null) continue;
      const target = {kind: match.kind, identifier: match.identifier ?? null};
      if (!argFits(port, target)) {
        const otherStructure = port.kind === 'STRUCTURE' && match.kind === 'STRUCTURE';
        this.add(
          'local.arg_kind',
          where.node.id,
          {
            call: name,
            argument: argument.key,
            port_kind: otherStructure ? `${match.kind} ${match.identifier ?? ''}` : match.kind,
            path,
            kind: otherStructure ? `${port.kind} ${port.identifier ?? ''}` : port.kind,
          },
          where.key,
        );
      }
    }
  }

  private visitUtilCall(call: BlokUtilCall, where: Where, top: boolean, scope: Scope): void {
    const functions = this.view?.functions ?? this.vocabulary.functions;
    const fn = functions.get(call.operation);
    if (!fn) {
      if (!this.vocabulary.functionNamespaces.includes(call.operation.split('.')[0]) || !call.operation.includes('.')) {
        this.add('expr.unknown_callee', where.node.id, {callee: call.operation}, where.key);
      } else if (this.view) {
        this.add('expr.unknown_function', where.node.id, {function: call.operation}, where.key);
      }
      return;
    }
    if (fn.effect && !top) this.add('callback.nested', where.node.id, {what: call.operation}, where.key);
    if (call.operation in VERBS && top) this.checkQueryEffect(call, where);
    if (call.operation === PICK_FUNCTION) this.checkPick(call, where);
    if (LOCAL_EFFECTS.has(call.operation) && top) this.checkLocalEffect(call, where, scope);
    const keys = new Set((call.arguments ?? []).map(argument => argument.key).filter((key): key is string => key != null));
    const unknown = [...keys].filter(key => !fn.keys.includes(key) && !DIGITS.test(key)).sort();
    if (unknown.length) {
      this.add('expr.arguments', where.node.id, {function: call.operation, detail: `has no argument '${unknown[0]}' (${fn.keys.join(', ')})`}, where.key);
    }
    const missing = fn.requiredKeys.filter(key => !keys.has(key));
    if (missing.length) this.add('expr.arguments', where.node.id, {function: call.operation, detail: `needs ${missing.join(', ')}`}, where.key);
  }

  /** `local.set` / `local.reset` / `local.toggle`: a declared local in scope (or a path below one), named by a literal; toggle only of a BOOL. */
  private checkLocalEffect(call: BlokUtilCall, where: Where, scope: Scope): void {
    const named = (call.arguments ?? []).find(argument => argument.key === 'local');
    if (!named) return; // expr.arguments says it is missing
    const target = named.value_literal;
    if (typeof target !== 'string' || named.value_path != null || named.util_call != null || named.agent_call != null || named.value_list != null || named.value_dict != null) {
      this.add('local.effect_target', where.node.id, {function: call.operation, target: argumentWhat(named), problem: 'which is not named by a literal'}, where.key);
      return;
    }
    const root = target.split('.')[0];
    const binding = scope.get(root);
    if (!isLocalBinding(binding)) {
      const problem = scope.has(root) ? `which is ${bindingWhat(root, binding, this.into)}, not a local` : 'which is no declared local in scope';
      this.add('local.effect_target', where.node.id, {function: call.operation, target, problem}, where.key);
      return;
    }
    this.boundLocals.add(binding.node);
    if (call.operation !== LOCAL_SUGAR.toggle) return;
    const kind = this.localPort(binding, target)?.kind ?? null;
    if (kind !== null && kind !== 'BOOL' && kind !== LOCAL_ANY) {
      this.add('local.effect_kind', where.node.id, {function: call.operation, target, kind}, where.key);
    }
  }

  /** `query.refetch` / `query.fetch_more`: a declared query, named by a literal; fetch_more only of one that declares `more`. */
  private checkQueryEffect(call: BlokUtilCall, where: Where): void {
    const verb = VERBS[call.operation];
    const named = (call.arguments ?? []).find(argument => argument.key === 'query');
    if (!named) return; // expr.arguments says it is missing
    const name = named.value_literal;
    if (typeof name !== 'string' || named.value_path != null || named.util_call != null || named.value_list != null || named.value_dict != null) {
      this.add('query.effect_target', where.node.id, {function: call.operation, verb, what: argumentWhat(named)}, where.key);
      return;
    }
    const path = `queries.${name}.${verb}()`;
    if (!this.kind.roots.includes('queries')) {
      this.notInKind(where.node.id, path, 'queries', where.key);
      return;
    }
    const query = this.queries.get(name);
    if (!query) {
      this.add('query.unknown', where.node.id, {path, name, names: [...this.queries.keys()].sort().join(', ') || 'none'}, where.key);
      return;
    }
    if (call.operation === FETCH_MORE_FUNCTION && query.more == null) this.add('query.fetch_more', where.node.id, {path, name}, where.key);
  }

  /** What a foreach's `index` is bound to: the item's 0-based position. `scope` holds the loop variable already. */
  private bindIndex(name: string, where: Where, scope: Scope): Binding {
    if (this.vocabulary.reserved.has(name)) this.add('roots.reserved', where.node.id, {name});
    else if (scope.has(name)) {
      this.add('roots.shadow', where.node.id, {name, first: bindingWhat(name, scope.get(name), this.into), second: `the index of <foreach> (${where.node.id})`});
    }
    return {key: name, kind: 'INT'};
  }

  private bindLet(name: string, items: BlokComponentProp | null, where: Where, scope: Scope): Binding {
    if (this.vocabulary.reserved.has(name)) this.add('roots.reserved', where.node.id, {name});
    else if (scope.has(name)) {
      this.add('roots.shadow', where.node.id, {name, first: bindingWhat(name, scope.get(name), this.into), second: `the let of <foreach> (${where.node.id})`});
    }
    const keyed = (where.node.props ?? []).some(prop => prop.key === FOREACH_KEY);
    const literal = items?.static_value;
    if (!keyed && Array.isArray(literal) && literal.some(item => typeof item === 'object' && item !== null)) {
      this.add('foreach.position_key', where.node.id, {let: name});
    }
    const path = items?.dynamic_value?.path;
    if (path == null) return openMatch(name);
    const resolved = this.resolve(path, null, scope, whereText(where), where);
    if (resolved === null || isOpen(resolved)) return openMatch(name);
    const children = resolved.children ?? [];
    if (children.length === 1 && children[0].key === ITEM) {
      const item = children[0];
      if (!keyed && (item.children?.length || (item.kind != null && COMPOUND_KINDS.has(item.kind)))) {
        this.add('foreach.position_key', where.node.id, {let: name});
      }
      return {...item, key: name};
    }
    if (resolved.kind == null || resolved.kind === 'LIST') return openMatch(name);
    this.add('path.unknown', where.node.id, {path, detail: `${FOREACH_ITEMS} of a foreach reads a list, not this ${resolved.kind.toLowerCase()}`}, FOREACH_ITEMS);
    return openMatch(name);
  }

  /** A `<let>`'s own attributes and where it stands, as a `<local>`'s. */
  private checkLetPosition(node: BlokComponentNode, parent: BlokComponentNode | null): void {
    const problem = letProblem(node);
    if (problem !== null) {
      this.findings.push(problem);
      return;
    }
    const name = letName(node) ?? '?';
    if (parent === null) {
      this.add('let.position', node.id, {name, problem: "is a blok's root; a blok is a <Blok>"});
      return;
    }
    const siblings = parent.children ?? [];
    const other = siblings
      .slice(0, siblings.indexOf(node))
      .find(sibling => sibling.component !== LOCAL_COMPONENT && sibling.component !== LET_COMPONENT);
    if (other) {
      const shown = other.component === TEXT_NODE ? 'text' : `<${other.component}>`;
      this.add('let.position', node.id, {
        name,
        problem: `comes after ${shown} (${other.id}); lets come first among their parent's children, with the locals`,
      });
    }
    if ([QUERY_COMPONENT, SUBSCRIPTION_COMPONENT, LOCAL_COMPONENT, LET_COMPONENT, VAR_COMPONENT].includes(parent.component)) {
      this.add('let.position', node.id, {name, problem: `is inside <${parent.component}>, which declares, and draws nothing`});
    } else if (this.view) {
      const spec = this.view.components.get(parent.component);
      if (spec && !spec.acceptsChildren) this.add('let.position', node.id, {name, problem: `is inside <${parent.component}>, which takes no children`});
    }
  }

  private bindValue(name: string, node: BlokComponentNode, scope: Scope): Binding {
    if (this.vocabulary.reserved.has(name)) {
      this.add('roots.reserved', node.id, {name});
    } else if (scope.has(name)) {
      this.add('roots.shadow', node.id, {name, first: bindingWhat(name, scope.get(name), this.into), second: `the let ${node.id}`});
    }
    // Its shape is the expression's: open, every path below it read as written.
    return openMatch(name);
  }

  private bindLocal(name: string, node: BlokComponentNode, scope: Scope): Binding {
    if (scope.has(name) && !this.vocabulary.reserved.has(name)) {
      this.add('roots.shadow', node.id, {name, first: bindingWhat(name, scope.get(name), this.into), second: `the local ${node.id}`});
    }
    const resolved = this.resolved.get(node.id);
    if (!resolved) return openMatch(name);
    return {local: true, node: node.id, name, port: resolved.local};
  }

  private bindInto(call: BlokAgentCall): Match {
    const dependency = this.dependencies.get(call.dependency);
    const action = actionKeyFor(call);
    let returns: readonly BlokPortMatch[] | null = null;
    for (const demand of dependency?.action_dependencies ?? []) {
      if (demand.key === action && demand.demand) returns = demand.demand.return_matches ?? null;
    }
    return taskRecordMatch('record', returns);
  }

  /* -- paths -- */

  /**
   * What `path` holds, recording a finding (and returning null) when it holds
   * nothing. `where` is null for a query's variables and a foreach's items
   * (no callback, no error slot); `at` then names the node for the finding.
   */
  resolve(path: string, where: Where | null, scope: Scope, owner: string, at?: Where): Match {
    const {vocabulary} = this;
    const place = where ?? at ?? null;
    const nodeId = place ? place.node.id : owner;
    const propKey = place?.key;
    const parts = path.split('.');
    const [root, ...rest] = parts;
    const report = (code: string, fields: DiagnosticFields) => this.add(code, nodeId, fields, propKey);
    if (scope.has(root)) {
      const binding = scope.get(root) ?? null;
      if (isLocalBinding(binding)) {
        const local = binding.port;
        if (local.kind === LOCAL_ANY || OPAQUE_KINDS.has(local.kind)) return openMatch(root);
        return this.descend({...portMatch(local), key: root}, rest, path, nodeId, propKey);
      }
      if (this.into.has(root)) this.checkReturns(path, rest, nodeId, propKey);
      return this.descend(binding, rest, path, nodeId, propKey);
    }
    if (root === 'event') {
      if (!where || !where.callback) {
        report('roots.event_outside_callback', {path});
        return null;
      }
      return this.eventField(rest, path, where);
    }
    if (root === 'error') {
      if (!where || !where.inError) {
        report('roots.error_outside_boundary', {path});
        return null;
      }
      return this.descend(recordMatch('error', vocabulary.records.error.fields), rest, path, nodeId, propKey);
    }
    if (!(root in vocabulary.dataRoots)) {
      const namespace = vocabulary.functionNamespaces.includes(root);
      report('roots.unknown', {path, root: namespace ? `${root} (a function namespace)` : root});
      return null;
    }
    // `agents` is how a custom blok writes `deps`: a stored tree never holds it.
    if (!this.reads(root) || root === AGENTS_ROOT) {
      this.notInKind(nodeId, path, root, propKey);
      return null;
    }
    switch (root) {
      case 'then':
        if (rest.length) report('path.unknown', {path, detail: 'then is a moment (null while live), it has no fields'});
        return {key: 'then', kind: 'STRING', nullable: true};
      case 'self':
        return this.agent(this.dependencies.get('self') ?? null, 'self', rest, path, nodeId, propKey);
      case 'deps': {
        if (!rest.length) {
          report('roots.whole', {path, root: 'deps'});
          return null;
        }
        // An agent blok's dependencies are in its own tree (`cells.microscope`, stored
        // `deps.cells__microscope`): one it does not declare is unknown, mounted or not;
        // one it declares and this side cannot type is open.
        if (this.declares(rest[0]) && rest[0] !== 'self') {
          const split = splitReference(rest[0]);
          const key = split ? split[0] : rest[0];
          if (split && this.declared.has(key) && split[1] === OPTIONS_SEGMENT) return this.options(key, rest.slice(1), path, nodeId, propKey);
          if (this.undeclared(rest[0])) {
            report('deps.unknown', {path, key: split ? `${key}.${split[1]}` : rest[0], keys: this.dependencyKnown(key), hint: dependencyHint(key, this.kindName)});
            return null;
          }
          const found = this.dependencies.get(rest[0]);
          return found ? this.agent(found, rest[0], rest.slice(1), path, nodeId, propKey) : openMatch(path);
        }
        const dependency = this.dependencies.get(rest[0]);
        if (!dependency) {
          if (!this.mounted || this.declares(rest[0])) return openMatch(path);
          report('deps.unknown', {path, key: rest[0], keys: [...this.dependencies.keys()].sort().join(', ') || 'none', hint: dependencyHint(rest[0], this.kindName)});
          return null;
        }
        return this.agent(dependency, rest[0], rest.slice(1), path, nodeId, propKey);
      }
      case 'args':
        if (!rest.length) {
          report('roots.whole', {path, root: 'args'});
          return null;
        }
        if (this.scope.args !== null && !this.scope.args.includes(rest[0])) {
          report('args.unknown', {path, key: rest[0], keys: this.scope.args.join(', ') || 'none'});
          return null;
        }
        return openMatch(path);
      case 'assign':
        // `assign.given.<key>` is open below `given`: one flag per argument of the action.
        if (rest[0] === GIVEN_FIELD && rest.length > 1) {
          if (this.scope.args !== null && !this.scope.args.includes(rest[1])) {
            report('args.unknown', {path, key: rest[1], keys: this.scope.args.join(', ') || 'none'});
            return null;
          }
          return {key: rest[1], kind: 'BOOL'};
        }
        return this.descend(recordMatch('assign', vocabulary.records.assign.fields), rest, path, nodeId, propKey);
      case PORT_ROOT: {
        // `port.value` is the port's own type where the mount says it; the rest is the record.
        const value = this.scope.port ?? null;
        const overrides = value === null ? undefined : {[PORT_VALUE_FIELD]: {...value, at: null, nullable: true}};
        return this.descend(recordMatch(PORT_ROOT, vocabulary.records.port.fields, overrides), rest, path, nodeId, propKey);
      }
      case 'task':
        this.checkReturns(path, rest, nodeId, propKey);
        return this.descend(taskRecordMatch('task'), rest, path, nodeId, propKey);
      case 'viewer':
        return this.descend(recordMatch('viewer', vocabulary.records.viewer.fields), rest, path, nodeId, propKey);
      case 'queries': {
        if (!rest.length) {
          report('roots.whole', {path, root: 'queries'});
          return null;
        }
        if (!this.queries.has(rest[0])) {
          report('query.unknown', {path, name: rest[0], names: [...this.queries.keys()].sort().join(', ') || 'none'});
          return null;
        }
        const value = this.scope.query_values?.[rest[0]];
        const match = recordMatch(rest[0], vocabulary.records.query.fields, value ? {value} : undefined);
        return this.descend(match, rest.slice(1), path, nodeId, propKey);
      }
      case 'subscriptions':
        if (!rest.length) {
          report('roots.whole', {path, root: 'subscriptions'});
          return null;
        }
        if (!this.subscriptions.has(rest[0])) {
          report('subscription.unknown', {path, name: rest[0], names: [...this.subscriptions.keys()].sort().join(', ') || 'none'});
          return null;
        }
        return this.descend(recordMatch(rest[0], vocabulary.records.subscription.fields), rest.slice(1), path, nodeId, propKey);
      default:
        return openMatch(path);
    }
  }

  /** `<record>.returns.return0`: a return the action left unnamed (a warning). */
  private checkReturns(path: string, rest: readonly string[], nodeId: string, propKey: string | undefined): void {
    if (rest.length > 1 && rest[0] === RETURNS_FIELD && UNNAMED_RETURN.test(rest[1])) {
      this.add('returns.unnamed', nodeId, {path, port: rest[1]}, propKey);
    }
  }

  private eventField(rest: readonly string[], path: string, where: Where): Match {
    const prop = this.view?.components.get(where.node.component)?.props.find(candidate => candidate.key === where.key);
    if (!prop || prop.port.kind !== CALLBACK || !rest.length) return openMatch('event');
    const children = prop.port.children ?? [];
    const fields = children.map(field => field.key);
    const field = children.find(candidate => candidate.key === rest[0]);
    if (!field) {
      this.add(
        'callback.event_field',
        where.node.id,
        {field: rest[0], key: where.key, component: where.node.component, fields: fields.join(', ') || 'none'},
        where.key,
      );
      return null;
    }
    return this.descend(catalogMatch(field.key, field), rest.slice(1), path, where.node.id, where.key);
  }

  /** What a path below an agent (`self`, `deps.<key>`) holds. */
  private agent(
    dependency: BlokScopeDependency | null,
    key: string,
    rest: readonly string[],
    path: string,
    nodeId: string,
    propKey: string | undefined,
  ): Match {
    const {agentSegments} = this.vocabulary;
    if (!rest.length) return openMatch(key);
    const [head, ...tail] = rest;
    const report = (code: string, fields: DiagnosticFields) => this.add(code, nodeId, fields, propKey);
    if (head in agentSegments.fields) {
      if (tail.length) report('path.unknown', {path, detail: `${head} of an agent has no fields`});
      return {key: head, kind: head === AGENT_CONNECTED ? 'BOOL' : 'STRING'};
    }
    if (head === agentSegments.tasks) {
      if (!tail.length) {
        report('roots.whole', {path, root: `${key}.tasks`});
        return null;
      }
      const action = tail[0];
      let returns: readonly BlokPortMatch[] | null = null;
      if (dependency?.action_dependencies != null) {
        const demand = dependency.action_dependencies.find(candidate => candidate.key === action);
        if (!demand) {
          report('deps.unknown_action', {
            path,
            key,
            action,
            actions: dependency.action_dependencies.map(candidate => candidate.key).sort().join(', ') || 'none',
          });
          return null;
        }
        returns = demand.demand?.return_matches ?? null;
      }
      this.checkReturns(path, tail.slice(1), nodeId, propKey);
      return this.descend(taskRecordMatch(action, returns), tail.slice(1), path, nodeId, propKey);
    }
    if (head === agentSegments.assets) {
      if (tail.length !== 1 || (key === 'self' && this.scope.assets != null && !this.scope.assets.includes(tail[0]))) {
        report('deps.asset', {path});
        return null;
      }
      return {key: tail[0], kind: 'STRING'};
    }
    if (!dependency || dependency.state_dependencies == null) return openMatch(path);
    const state = dependency.state_dependencies.find(candidate => candidate.key === head);
    if (!state) {
      report('deps.unknown_state', {
        path,
        key,
        state: head,
        states: dependency.state_dependencies.map(candidate => candidate.key).sort().join(', ') || 'none',
      });
      return null;
    }
    return this.descend(stateMatch(state), tail, path, nodeId, propKey);
  }

  /** Follow `rest` down `match`'s children. */
  private descend(match: Match, rest: readonly string[], path: string, nodeId: string, propKey: string | undefined): Match {
    let current = match;
    for (let index = 0; index < rest.length; index += 1) {
      const part = rest[index];
      if (current === null || isOpen(current)) return current;
      // A structure reads below it as the reference it travels as.
      if (current.kind === 'STRUCTURE' && !current.children?.length) current = structureMatch(current);
      const children = current.children ?? [];
      let child = children.find(candidate => candidate.key === part) ?? null;
      if (!child && children.length === 1 && children[0].key === ITEM) child = children[0];
      if (!child) {
        const available = children.map(candidate => candidate.key).filter((key): key is string => key != null && key !== ITEM).sort();
        const whereText = rest.slice(0, index).join('.') || current.key || 'it';
        const detail = `'${part}' does not exist in ${whereText}${available.length ? ` (it has: ${available.join(', ')})` : ' (it has no fields)'}`;
        this.add('path.unknown', nodeId, {path, detail}, propKey);
        return null;
      }
      current = child;
    }
    return current;
  }
}

/* -------------------------------------------------------------------------- */
/* Logos                                                                      */
/* -------------------------------------------------------------------------- */

const demoItems = (prop: BlokComponentProp, demo: BlokCheckScope['demo']): number => {
  if (Array.isArray(prop.static_value)) return prop.static_value.length;
  const path = prop.dynamic_value?.path;
  if (path == null || !demo) return 0;
  const parts = path.split('.');
  const record = (value: unknown): Record<string, unknown> | null =>
    typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  let value: unknown;
  let rest: string[];
  if (parts[0] === 'self') {
    value = record(demo.deps)?.self;
    rest = parts.slice(1);
  } else if (parts[0] === 'deps') {
    value = demo.deps;
    rest = parts.slice(1);
  } else {
    value = parts[0] === 'task' ? demo.task : parts[0] === 'args' ? demo.args : undefined;
    rest = parts.slice(1);
  }
  for (const part of rest) {
    const container = record(value);
    if (!container || !(part in container)) return 0;
    value = container[part];
  }
  return Array.isArray(value) ? value.length : 0;
};

/** A logo is an icon: few nodes, shallow, little path data, and loops over few items. */
export const checkLogo = (tree: BlokComponentNode, demo?: BlokCheckScope['demo']): BlokFinding[] => {
  const {limits} = loadVocabulary();
  const findings: BlokFinding[] = [];
  let nodes = 0;
  let pathData = 0;
  const visit = (current: BlokComponentNode, depth: number) => {
    nodes += 1;
    if (depth > limits.logoMaxDepth) {
      findings.push(finding('logo.complexity', {detail: `a logo nests at most ${limits.logoMaxDepth} deep`}, {nodeId: current.id}));
    }
    for (const prop of current.props ?? []) {
      if (limits.logoPathDataProps.includes(prop.key) && typeof prop.static_value === 'string') pathData += prop.static_value.length;
      if (current.component === FOREACH && prop.key === FOREACH_ITEMS) {
        const items = demoItems(prop, demo);
        if (items > limits.logoMaxForeachItems) {
          findings.push(
            finding(
              'logo.complexity',
              {detail: `a foreach in a logo draws at most ${limits.logoMaxForeachItems} items, its demo has ${items}`},
              {nodeId: current.id},
            ),
          );
        }
      }
    }
    current.children?.forEach(child => visit(child, depth + 1));
  };
  visit(tree, 1);
  if (nodes > limits.logoMaxNodes) {
    findings.push(finding('logo.complexity', {detail: `a logo has at most ${limits.logoMaxNodes} components, this one ${nodes}`}, {nodeId: tree.id}));
  }
  if (pathData > limits.logoMaxPathData) {
    findings.push(
      finding('logo.complexity', {detail: `a logo holds at most ${limits.logoMaxPathData} characters of path data, this one ${pathData}`}, {nodeId: tree.id}),
    );
  }
  return findings;
};

/**
 * The view a blok is checked with when none is given: that of the catalog its
 * `<Blok catalog>` names when it is known here, the app's own when it names
 * none, and an incomplete base view (nothing reported unknown) otherwise.
 */
export const viewForTree = (tree: BlokComponentNode): BlokView => {
  const catalog = blokCatalog(tree);
  return catalog === null ? defaultBlokView() : blokViewFor(catalog);
};

/**
 * Every finding of `tree` mounted as `scope` says (unmounted by default),
 * against `view`: errors and warnings, in tree order. A root that is no
 * readable `<Blok>` is the one finding. `view` defaults to that of the catalog
 * the blok names (`viewForTree`); `null` skips every catalog rule.
 */
export const checkBlokTree = (
  tree: BlokComponentNode,
  scope: BlokCheckScope = unmountedBlokScope(),
  view: BlokView | null = viewForTree(tree),
): BlokFinding[] => {
  const problem = headerProblem(tree);
  if (problem !== null) return [problem];
  const header = blokHeader(tree) as BlokHeader;
  const bound = boundScope(tree, scope);
  const checker = new Checker(header, bound, view, resolveLocals(tree, bound.dependencies, view));
  checker.checkDeclarations(tree);
  checker.walk(tree);
  if (header.context === LOGO) checker.findings.push(...checkLogo(tree, scope.demo));
  else {
    // The blok's own <logo>, drawn and checked as the logo blok it stands for: the pens, the
    // logo catalog, the logo limits.
    const logo = blokLogoTree(tree);
    if (logo !== null) checker.findings.push(...checkBlokTree(logo, unmountedBlokScope(), logoView(view)));
  }
  checker.finish();
  return checker.findings;
};

/** The view a `<logo>` is drawn against: the blok's when it draws logos, else the base one. */
const logoView = (view: BlokView | null): BlokView | null =>
  view === null || view.components.has('Logo') ? view : defaultBlokView();
