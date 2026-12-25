import type { ListDependencyFragment } from "../rekuest";

/** A slot of the pinned agent under the name the implementation uses (`left` → `tray_a`). */
export type SlotName = { name: string; slot: string };
/** Its action, by key, for a method the implementation calls otherwise (`carry` → `transport`). */
export type ActionName = { name: string; action: string };
/** Its state, by key or interface, for a state the implementation reads otherwise. */
export type StateName = { name: string; state: string };
/** Its lock, by key, for a lock the implementation asks for otherwise. */
export type LockName = { name: string; lock: string };
/** An argument of its action, by key, for one the implementation passes to `method` otherwise. */
export type ArgName = { method: string; name: string; arg: string };

/** What a binding names otherwise, per kind. */
export type Names = {
  slots?: SlotName[] | null;
  actions?: ActionName[] | null;
  states?: StateName[] | null;
  locks?: LockName[] | null;
  args?: ArgName[] | null;
};

/** The field each kind's entries name the agent's own by. */
const TO = { slots: "slot", actions: "action", states: "state", locks: "lock" } as const;
export type NameKind = keyof typeof TO;

/** The non-empty name lists of `source`, with nothing but their own fields. */
const namesOf = (source: Names): Names => {
  const names: Names = {};
  for (const kind of Object.keys(TO) as NameKind[]) {
    const list = (source[kind] ?? []) as { name: string }[];
    if (list.length > 0) {
      const to = TO[kind];
      (names as Record<string, unknown>)[kind] = list.map((named) => ({
        name: named.name,
        [to]: (named as Record<string, string>)[to],
      }));
    }
  }
  if (source.args && source.args.length > 0)
    names.args = source.args.map(({ method, name, arg }) => ({ method, name, arg }));
  return names;
};

/** One level's pin: what an assign's `dependencies` take. */
export type ResolvedDependencyInput = {
  key: string;
  autoResolve?: boolean;
  mappedAgents: ({
    key: string;
    agent: string;
    dependencies?: ResolvedDependencyInput[] | null;
  } & Names)[];
};

/** What the picker shows of an agent. */
export type DependencyAgent = {
  id: string;
  name?: string | null;
  connected: boolean;
  /** WEBSOCKET, WEBHOOK or HUMAN (a person). */
  kind?: string | null;
  app: { identifier: string };
  release: { version: string };
  user: { sub: string };
};

/**
 * An implementation's dependencies form a tree: what a dependency binds may
 * have dependencies of its own. The server resolves the whole tree when the
 * root is assigned; `dependencyTree` is the same resolution as a dry run.
 *
 * Pins (`ResolvedDependencyInput`) are per level. A dependency key is a
 * parameter name and repeats across levels, so the pins for the level below
 * sit under the agent they are for (`mappedAgents[].dependencies`).
 */

/** One dependency of one level, as the dry run resolved it. */
export type DependencyNode = {
  key: string;
  /** Why an assign would refuse it; null or absent when it is met. */
  unmet?: string | null;
  /** Whether a person could do it instead ("Do it myself"), and if not, why. */
  manualPossible?: boolean | null;
  manualRefusal?: string | null;
  /** The dependency as declared, while its implementation still declares it. */
  dependency?: ListDependencyFragment | null;
  mappedAgents: DependencyBinding[];
};

export type DependencyBinding = {
  agentId: string;
  agent?: DependencyAgent | null;
  mappedImplementations: {
    key: string;
    implementation?: { id: string; interface: string; action: { id: string; name: string } } | null;
    resolvedDependencies?: DependencyNode[] | null;
  }[];
};

type Pin = ResolvedDependencyInput;

/** The pins as the server takes them: nothing but the input's own fields. */
export const toPins = (level: readonly Pin[] | null | undefined): Pin[] =>
  (level ?? []).map((pin) => ({
    key: pin.key,
    autoResolve: pin.autoResolve ?? false,
    mappedAgents: (pin.mappedAgents ?? []).map((mapped) => ({
      key: mapped.key,
      agent: mapped.agent,
      ...(mapped.dependencies && mapped.dependencies.length > 0
        ? { dependencies: toPins(mapped.dependencies) }
        : {}),
      ...namesOf(mapped),
    })),
  }));

/** `pin` with `agent`'s `kind` named `name` meaning its own `to`; `null` (or `to` = `name`) drops it.
 *  A method that means another action loses its argument names: they were the other's. */
export const withName = (
  pin: Pin,
  agent: string,
  kind: NameKind,
  name: string,
  to: string | null,
): Pin => ({
  ...pin,
  mappedAgents: pin.mappedAgents.map((mapped) => {
    if (mapped.agent !== agent) return mapped;
    const rest = ((mapped[kind] ?? []) as { name: string }[]).filter((named) => named.name !== name);
    const list = to && to !== name ? [...rest, { name, [TO[kind]]: to }] : rest;
    const next = { ...mapped, [kind]: list.length > 0 ? list : null };
    if (kind !== "actions" || !mapped.args) return next;
    const args = mapped.args.filter((given) => given.method !== name);
    return { ...next, args: args.length > 0 ? args : null };
  }),
});

/** `pin` with what is passed to `agent`'s `method` as `name` going to its argument `arg`; `null` drops it. */
export const withArgName = (
  pin: Pin,
  agent: string,
  method: string,
  name: string,
  arg: string | null,
): Pin => ({
  ...pin,
  mappedAgents: pin.mappedAgents.map((mapped) => {
    if (mapped.agent !== agent) return mapped;
    const rest = (mapped.args ?? []).filter((given) => given.method !== method || given.name !== name);
    const args = arg && arg !== name ? [...rest, { method, name, arg }] : rest;
    return { ...mapped, args: args.length > 0 ? args : null };
  }),
});

/** `withName` for a slot. */
export const withSlotName = (pin: Pin, agent: string, name: string, slot: string | null): Pin =>
  withName(pin, agent, "slots", name, slot);

/** `level` with the pin of `key` replaced, or dropped when it pins nothing. */
export const withPin = (level: readonly Pin[], key: string, pin: Pin | undefined): Pin[] => {
  const rest = level.filter((other) => other.key !== key);
  const keeps = pin && (pin.mappedAgents.length > 0 || pin.autoResolve);
  if (!keeps) return rest;
  const at = level.findIndex((other) => other.key === key);
  if (at < 0) return [...rest, pin];
  return [...rest.slice(0, at), pin, ...rest.slice(at)];
};

/**
 * What is bound on one agent declares dependencies of its own: the level
 * below. Several implementations of the agent may be bound; a pin under the
 * agent applies to every one that declares the key, so they read as one level.
 */
export const levelBelow = (binding: DependencyBinding): DependencyNode[] => {
  const byKey = new Map<string, DependencyNode>();
  for (const bound of binding.mappedImplementations) {
    for (const node of bound.resolvedDependencies ?? []) {
      const seen = byKey.get(node.key);
      if (!seen) byKey.set(node.key, node);
      else if (!seen.unmet && node.unmet) byKey.set(node.key, { ...seen, unmet: node.unmet });
    }
  }
  return [...byKey.values()];
};

/**
 * Pin the level below `agent`. A dependency that resolved by itself has no pin
 * to hang them under, so what it bound is pinned first: the same agents, now
 * by name.
 */
export const withLevelBelow = (
  pin: Pin | undefined,
  node: DependencyNode,
  agent: string,
  below: Pin[],
): Pin => {
  const pinned = pin && !pin.autoResolve && pin.mappedAgents.length > 0;
  const agents = pinned
    ? pin.mappedAgents
    : node.mappedAgents.map((binding) => ({ key: node.key, agent: binding.agentId }));
  return {
    key: node.key,
    autoResolve: false,
    mappedAgents: agents.map((mapped) =>
      mapped.agent === agent ? { ...mapped, dependencies: below } : mapped,
    ),
  };
};

/** Every unmet dependency of the tree, with the keys that lead to it. */
export const unmetDependencies = (
  nodes: readonly DependencyNode[] | null | undefined,
  path: string[] = [],
): { path: string[]; reason: string }[] =>
  (nodes ?? []).flatMap((node) => [
    ...(node.unmet ? [{ path: [...path, node.key], reason: node.unmet }] : []),
    ...node.mappedAgents.flatMap((binding) =>
      unmetDependencies(levelBelow(binding), [...path, node.key]),
    ),
  ]);

/** A task's frozen bindings, as far as its fragment selects them. */
export type FrozenDependency = {
  key: string;
  mappedAgents: ({
    agentId?: string | null;
    agent?: { id: string } | null;
    mappedImplementations?:
      | { key: string; resolvedDependencies?: FrozenDependency[] | null }[]
      | null;
  } & Names)[];
};

/**
 * The pins that bind a task's dependencies again, level by level: a rerun
 * reaches the same agents instead of resolving anew.
 */
export const pinsFromFrozen = (frozen: readonly FrozenDependency[] | null | undefined): Pin[] =>
  (frozen ?? []).map((dependency) => ({
    key: dependency.key,
    autoResolve: false,
    mappedAgents: dependency.mappedAgents.flatMap((binding) => {
      const agent = binding.agentId ?? binding.agent?.id;
      if (!agent) return [];
      const below = new Map<string, FrozenDependency>();
      for (const bound of binding.mappedImplementations ?? []) {
        for (const inner of bound.resolvedDependencies ?? []) {
          if (!below.has(inner.key)) below.set(inner.key, inner);
        }
      }
      const dependencies = pinsFromFrozen([...below.values()]);
      return [
        {
          key: dependency.key,
          agent,
          ...(dependencies.length > 0 ? { dependencies } : {}),
          ...namesOf(binding),
        },
      ];
    }),
  }));

/** How many agents a dependency takes. */
export const pickLimits = (dependency: ListDependencyFragment): { min: number; max: number } => {
  if (dependency.singular) return { min: dependency.optional ? 0 : 1, max: 1 };
  return {
    min: dependency.minViableInstances ?? (dependency.optional ? 0 : 1),
    max: dependency.maxViableInstances ?? Infinity,
  };
};

/** The same, as the picker says it; nothing when any number will do. */
export const pickHint = (dependency: ListDependencyFragment): string | null => {
  if (dependency.singular) return "One agent";
  const min = dependency.minViableInstances;
  const max = dependency.maxViableInstances;
  if (min != null && max != null) return min === max ? `${min} agents` : `${min}–${max} agents`;
  if (min != null) return `At least ${min} agents`;
  if (max != null) return `Up to ${max} agents`;
  return null;
};

/** An agent as people call it: its name, else the app it runs. */
export const agentLabel = (agent: DependencyAgent | null | undefined, id: string): string =>
  agent?.name?.trim() || agent?.app.identifier || id;

/**
 * Whether these pins name an agent: the user chose, where the default is
 * "whoever is there". Pins below sit under a named agent, so this level tells.
 */
export const namesAgents = (level: readonly Pin[] | null | undefined): boolean =>
  (level ?? []).some((pin) => (pin.mappedAgents ?? []).length > 0);

/** The agents a level reaches, each once, in the order they are bound. */
export const agentsOf = (
  nodes: readonly DependencyNode[] | null | undefined,
): { id: string; agent?: DependencyAgent | null }[] => {
  const seen = new Map<string, { id: string; agent?: DependencyAgent | null }>();
  for (const node of nodes ?? []) {
    for (const binding of node.mappedAgents) {
      if (!seen.has(binding.agentId)) seen.set(binding.agentId, { id: binding.agentId, agent: binding.agent });
    }
  }
  return [...seen.values()];
};

/**
 * Whether a dependency still waits for the user: it is required, it may not
 * resolve by itself, and no agent is pinned. The form refuses to submit it.
 */
export const awaitsPick = (dependency: ListDependencyFragment, pin: Pin | undefined): boolean => {
  if (dependency.optional) return false;
  if ((pin?.mappedAgents ?? []).length > 0) return false;
  return !(dependency.autoResolvable && (pin?.autoResolve || !pin));
};
