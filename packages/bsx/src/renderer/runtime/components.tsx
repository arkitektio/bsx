import * as React from 'react';
import {z} from 'zod';
import {blokPlatform} from '../../platform';
import {BlokResolutionError, useNodeLocked, useNodeStatus, useResolvedProp} from './hooks';
import {useBlokRuntime} from './context';
import {BlokNodeStateContext, type BlokNodeState} from './nodeState';
import {readScopedPath, useBlokScope} from './scope';
import {READY, combineStatus, type BlokSourceStatus} from './status';
import type {BlokComponentNode, BlokComponentProp, BlokObjectSchema} from './types';
import type {SpecPort} from '../../spec/ports';

export type BlokRenderArgs<TSchema extends BlokObjectSchema = BlokObjectSchema> = {
  props: ReadonlyArray<BlokComponentProp>;
  buildChild: (id: string, basePath?: string) => React.ReactNode;
  component: BlokComponentNode;
  schema: TSchema;
};

/** The renderer a component lives in. A blok's tree starts in `panel`. */
export type BlokComponentContext = 'panel' | 'scene' | 'logo';

/**
 * Where a component may sit in a tree. Published with the catalog, so the
 * server refuses a misplaced component at registration instead of the viewer
 * failing at render.
 */
export type BlokComponentPlacement = {
  /** The context the component may be placed in. Defaults to `html`. */
  context?: BlokComponentContext;
  /** The context of its children when it differs from its own: it bridges two renderers. */
  childrenContext?: BlokComponentContext;
  /**
   * Placed in whichever context is in force, which its children inherit:
   * control flow that renders nothing of its own (`foreach`, `if`, `fragment`).
   * `context` and `childrenContext` are then ignored.
   */
  inheritsContext?: boolean;
  /** At least one of these must be an ancestor, at any depth. */
  downstreamOf?: readonly string[];
  /** None of these may be an ancestor. */
  notDownstreamOf?: readonly string[];
};

/** Props the server holds to more than their shape: an `ASSET` prop names a file its app registered. */
export type BlokPropKind = 'ASSET';

/** A field of what a callback is called with (`event.value`): its port, or a zod schema of it. */
export type BlokEventField = {key: string; port: SpecPort | z.ZodTypeAny; description: string};

type BlokComponentApi = {
  /** Set when the component renders declared children its schema has no `children` prop for. */
  acceptsChildren?: boolean;
  placement?: BlokComponentPlacement;
  propKinds?: Readonly<Record<string, BlokPropKind>>;
  /**
   * The prop naming where this component writes a record it owns (a read's
   * `BlokResourceRecord`): `"bind"` on `Query`. The editor warns when another
   * node binds the same path, since only one may write it.
   */
  writesRecordTo?: string;
  /** The prop text children fill (`<Button>Grip</Button>` sets `label`). */
  textProp?: string;
  /** Per callback prop, the fields of the event it is called with (`[]`: none). */
  events?: Readonly<Record<string, readonly BlokEventField[]>>;
  /** Per timed callback prop, its default debounce in ms. */
  debounce?: Readonly<Record<string, number>>;
  /**
   * The callback props whose every event is its own request (`onDraw`: each shape
   * drawn): they call again while an earlier call runs. Any other waits for it, so
   * a double press starts one task and a dragged slider no queue of them.
   */
  repeats?: readonly string[];
  /** Per `bind` prop, what the control writes (`Slider.bind`: a FLOAT): its port, or a zod schema of it. */
  bindKinds?: Readonly<Record<string, SpecPort | z.ZodTypeAny>>;
  /** The blok kinds it may be placed in (`assign`); any kind when left out. */
  kinds?: readonly string[];
  /** The service it needs where it is drawn (`mikro`): without it a notice shows in its place. */
  service?: string;
  /** The minor of its catalog that added it; the first when left out. */
  since?: number;
  /** Takes any prop beside its schema's; an `on<Name>` one is a callback (`Frame`). */
  openProps?: boolean;
};

/**
 * One component of a catalog contract: what it takes (`schema`, whose
 * `.describe()` strings are the published documentation) and where it may sit.
 * Nothing about how it is drawn: that is an implementation's.
 */
export type BlokComponentContract<TSchema extends BlokObjectSchema = BlokObjectSchema> = BlokComponentApi & {
  schema: TSchema;
};

export type BlokComponentDefinition = BlokComponentApi & {
  name: string;
  schema: BlokObjectSchema;
  render: React.ComponentType<BlokRenderArgs>;
  /** The catalog it is of (`base@4` for a component of one of its families, `newswitch`); unset for one built on its own. */
  origin?: string;
};

export const createBlokComponent = <TSchema extends BlokObjectSchema>(
  api: BlokComponentApi & {name: string; schema: TSchema},
  render: React.ComponentType<BlokRenderArgs<TSchema>>,
): BlokComponentDefinition => ({
  name: api.name,
  schema: api.schema,
  acceptsChildren: api.acceptsChildren,
  placement: api.placement,
  propKinds: api.propKinds,
  writesRecordTo: api.writesRecordTo,
  textProp: api.textProp,
  events: api.events,
  debounce: api.debounce,
  repeats: api.repeats,
  bindKinds: api.bindKinds,
  kinds: api.kinds,
  service: api.service,
  since: api.since,
  openProps: api.openProps,
  render: render as React.ComponentType<BlokRenderArgs>,
});

export type BlokNodeErrorProps = {componentId: string; title: string; detail?: string};

/**
 * How a node's error is shown where the default card cannot be: inside a 3D
 * scene nothing can render a `div`, so the scene reports the error beside the
 * view instead; inside an SVG (a logo) the logo draws its own.
 */
export const BlokNodeErrorSurface = React.createContext<React.ComponentType<BlokNodeErrorProps> | null>(
  null,
);

/** Inline, non-fatal error display for a single node. */
export const BlokNodeError = (props: BlokNodeErrorProps) =>
  // The surface is a component chosen by context, not one created here.
  React.createElement(React.useContext(BlokNodeErrorSurface) ?? blokPlatform().primitives.ErrorCard ?? DomErrorCard, props);

const DomErrorCard = (props: BlokNodeErrorProps) => (
  <div data-blok-error={props.componentId} className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
    <div className="font-medium text-destructive">{props.title}</div>
    {props.detail ? <div className="mt-1 text-foreground">{props.detail}</div> : null}
    <div className="mt-1 text-xs text-muted-foreground">Component: {props.componentId}</div>
  </div>
);

type BlokNodeBoundaryProps = {
  componentId: string;
  componentName: string;
  children: React.ReactNode;
};

type BlokNodeBoundaryState = {error: Error | null};

/**
 * Contains a failure to the node that caused it.
 *
 * Without this, anything thrown while resolving a prop — an unknown catalog
 * function, mismatched function arguments, a component blowing up on malformed
 * data — unmounts the entire surface. A blok payload is untrusted input from
 * the backend, so a bad node must degrade to an error card, not a blank screen.
 */
export class BlokNodeBoundary extends React.Component<
  BlokNodeBoundaryProps,
  BlokNodeBoundaryState
> {
  constructor(props: BlokNodeBoundaryProps) {
    super(props);
    this.state = {error: null};
  }

  static getDerivedStateFromError(error: Error): BlokNodeBoundaryState {
    return {error};
  }

  componentDidCatch(error: Error) {
    console.error(`[blok] node "${this.props.componentId}" failed to render`, error);
  }

  componentDidUpdate(previousProps: BlokNodeBoundaryProps) {
    // A new payload gets a fresh chance to render.
    if (previousProps.componentId !== this.props.componentId && this.state.error) {
      this.setState({error: null});
    }
  }

  render() {
    const {error} = this.state;

    if (!error) {
      return this.props.children;
    }

    const title =
      error instanceof BlokResolutionError
        ? `Cannot resolve "${error.propKey}" on <${this.props.componentName}>`
        : `<${this.props.componentName}> failed to render`;

    return (
      <BlokNodeError componentId={this.props.componentId} title={title} detail={error.message} />
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Statuses, guards and boundaries                                            */
/* -------------------------------------------------------------------------- */

/** The renderer a node draws in: what decides how a pending node shows (a skeleton only in a panel). */
export const BlokDrawContext = React.createContext<BlokComponentContext>('panel');

export const useBlokDrawContext = (): BlokComponentContext => React.useContext(BlokDrawContext);

/**
 * What the nearest `<suspense>` collects: each node below it that is pending
 * or failed. A node reports while it is mounted, and withdraws on unmount.
 */
export type BlokSuspenseReporter = {report: (nodeId: string, status: BlokSourceStatus | null) => void};

export const BlokSuspenseContext = React.createContext<BlokSuspenseReporter | null>(null);

/** Reports a node's status to the nearest boundary; returns whether one caught it. */
export const useSuspenseReport = (nodeId: string, status: BlokSourceStatus): boolean => {
  const boundary = React.useContext(BlokSuspenseContext);
  const suspends = status.status === 'pending' || status.status === 'failed';
  React.useEffect(() => {
    if (!boundary) return;
    boundary.report(nodeId, suspends ? status : null);
  }, [boundary, nodeId, status, suspends]);
  React.useEffect(() => {
    if (!boundary) return;
    return () => boundary.report(nodeId, null);
  }, [boundary, nodeId]);
  return boundary !== null;
};

/** `when={...}` on any component guards that one component; `if` and `else` read it as their condition. */
export const WHEN_PROP = 'when';
const OWN_WHEN = new Set(['if', 'else']);
const WHEN_SCHEMA = z.unknown();

const DomSkeleton = ({componentId}: {componentId: string}) => (
  <div
    data-blok-pending={componentId}
    aria-busy="true"
    className="h-5 w-full max-w-48 animate-pulse rounded-md bg-muted"
  />
);

/** The marker a locked node is wrapped in: no box of its own (`display: contents`), so the layout stays. */
const DomLocked = ({reason, children}: {reason: string; children?: React.ReactNode}) => (
  <span className="contents" data-locked="" title={reason}>
    {children}
  </span>
);

/** A pending node's placeholder: the platform's (`configureBlokPlatform({primitives})`), or a DOM skeleton. */
const NodeSkeleton = (props: {componentId: string}) =>
  React.createElement(blokPlatform().primitives.Skeleton ?? DomSkeleton, props);

const NodeGuard = (props: {
  component: BlokComponentNode;
  definition: BlokComponentDefinition;
  children: React.ReactNode;
}) => {
  const {component, definition} = props;
  const drawContext = React.useContext(BlokDrawContext);
  const guarded = !OWN_WHEN.has(component.component) && (component.props ?? []).some(prop => prop.key === WHEN_PROP);
  const guard = useResolvedProp(component, guarded ? WHEN_PROP : undefined, WHEN_SCHEMA);
  const nodeStatus = useNodeStatus(component, definition.schema);
  const guardStatus = guard.ok ? (guard.status ?? READY) : READY;
  const status = combineStatus(nodeStatus, guardStatus);
  const caught = useSuspenseReport(component.id, status);

  // Busy while a task one of its callbacks started runs: a promise the host returned, or a record it writes.
  const [inFlight, setInFlight] = React.useState(0);
  const track = React.useCallback((pending: Promise<unknown>) => {
    setInFlight(count => count + 1);
    const settle = () => setInFlight(count => Math.max(0, count - 1));
    pending.then(settle, settle);
  }, []);
  const scope = useBlokScope();
  const intoNames = React.useMemo(
    () => (component.props ?? []).flatMap(prop => (prop.agent_call && prop.declares_value ? [prop.declares_value] : [])),
    [component.props],
  );
  const intoRunning = useBlokRuntime(state =>
    intoNames.some(name => {
      const record = readScopedPath(state.dataModel, name, scope);
      return typeof record === 'object' && record !== null && (record as {running?: unknown}).running === true;
    }),
  );
  const stale = status.status === 'stale';
  const busy = inFlight > 0 || intoRunning;
  const nodeState = React.useMemo<BlokNodeState>(() => ({stale, busy, track, repeats: definition.repeats}), [busy, definition.repeats, stale, track]);

  if (status.status === 'pending' || status.status === 'failed') {
    // Inside a boundary its fallback or error shows; on its own a node shows
    // its own skeleton or inline error, so a blok never blanks entirely.
    if (caught || definition.placement?.inheritsContext || drawContext !== 'panel') return null;
    if (status.status === 'failed') {
      return <BlokNodeError componentId={component.id} title="Could not load" detail={status.error ?? undefined} />;
    }
    return <NodeSkeleton componentId={component.id} />;
  }
  if (guarded && guard.ok && !guard.value) return null;

  return <BlokNodeStateContext.Provider value={nodeState}>{props.children}</BlokNodeStateContext.Provider>;
};

const BlokComponentRendererInner = (props: {
  definition: BlokComponentDefinition;
  props: ReadonlyArray<BlokComponentProp>;
  buildChild: (id: string, basePath?: string) => React.ReactNode;
  component: BlokComponentNode;
}) => {
  const RenderComponent = props.definition.render;
  const locked = useNodeLocked(props.props);
  const parentContext = React.useContext(BlokDrawContext);
  const placement = props.definition.placement ?? {};
  const own = placement.inheritsContext ? parentContext : (placement.context ?? 'panel');
  const forChildren = placement.inheritsContext ? parentContext : (placement.childrenContext ?? own);

  const rendered = (
    <BlokNodeBoundary
      componentId={props.component.id}
      componentName={props.definition.name}
    >
      <BlokDrawContext.Provider value={own}>
        <NodeGuard component={props.component} definition={props.definition}>
          <BlokDrawContext.Provider value={forChildren}>
            <RenderComponent
              props={props.props}
              buildChild={props.buildChild}
              component={props.component}
              schema={props.definition.schema}
            />
          </BlokDrawContext.Provider>
        </NodeGuard>
      </BlokDrawContext.Provider>
    </BlokNodeBoundary>
  );

  // A node whose action a held lock keeps from running is marked for the `locked:`
  // variant. The marker takes no box (`display: contents`), so the layout stays; a
  // scene or a logo cannot hold an element, and is not marked.
  if (!locked || own !== 'panel') return rendered;
  const Locked = blokPlatform().primitives.Locked ?? DomLocked;
  return <Locked reason={locked}>{rendered}</Locked>;
};

/**
 * Memoized so a store update re-renders only the nodes that subscribe to the
 * changed paths, instead of the whole tree walking down from the root.
 */
export const BlokComponentRenderer = React.memo(BlokComponentRendererInner);
