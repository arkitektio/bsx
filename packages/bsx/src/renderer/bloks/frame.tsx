import * as React from 'react';
import {z} from 'zod';
import {frameSchema, type frameContracts} from '../../catalogs/parts/frame';
import {
  FRAME_CONNECT,
  FRAME_MAX_PAYLOAD,
  FRAME_PROTOCOL,
  FRAME_THEME_TOKENS,
  eventName,
  eventProp,
  type FrameHostMessage,
  type FrameTheme,
} from '../../frame/protocol';
import {blokPlatform} from '../../platform';
import {isOpenEvent} from '../../spec/catalogs';
import {cn} from '../../vendor/core/util/utils';
import {useBlokAsset} from '../assets';
import {
  UNIVERSAL_PROPS,
  isRecord,
  useBlok,
  useBlokRuntime,
  useEventAction,
  useValue,
  type BlokComponentNode,
  type BlokComponentProp,
  type BlokRender,
} from '../runtime';

type Contracts = typeof frameContracts;
type Run = (payload?: unknown) => void;

const ANY = z.unknown();
const OWN = new Set(Object.keys(frameSchema.shape));
/** Events a frame may emit per second; the rest are dropped. */
const EVENTS_PER_SECOND = 60;
const MAX_HEIGHT = 100_000;
const DEFAULT_HEIGHT = 150;

const message = (reason: unknown) => (reason instanceof Error ? reason.message : String(reason));

const hex = (bytes: ArrayBuffer): string =>
  [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');

/** Bundles by reference, verified and decoded once however often they are shown. */
const bundles = new Map<string, Promise<string>>();

const verifiedBundle = (ref: string, load: () => Promise<Uint8Array>): Promise<string> => {
  const known = bundles.get(ref);
  if (known) return known;
  const loading = (async () => {
    const bytes = await load();
    const actual = `sha256:${hex(await crypto.subtle.digest('SHA-256', bytes as BufferSource))}`;
    if (actual !== ref) throw new Error(`The stored frame is ${actual}, not ${ref}.`);
    return new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  })();
  bundles.set(ref, loading);
  loading.catch(() => bundles.delete(ref));
  return loading;
};

const readTheme = (colorScheme: 'light' | 'dark'): FrameTheme => {
  const tokens: Record<string, string> = {};
  if (typeof document !== 'undefined') {
    const style = getComputedStyle(document.documentElement);
    for (const token of FRAME_THEME_TOKENS) {
      const value = style.getPropertyValue(`--${token}`).trim();
      if (value) tokens[token] = value;
    }
  }
  return {colorScheme, tokens};
};

/** A payload as plain JSON, or null when it is none or too large. */
const plainPayload = (payload: unknown): {value: unknown} | null => {
  try {
    const text = JSON.stringify(payload ?? {});
    return text.length > FRAME_MAX_PAYLOAD ? null : {value: JSON.parse(text)};
  } catch {
    return null;
  }
};

/** One value prop, resolved and handed up. */
const FrameValue = ({
  component,
  prop,
  onValue,
}: {
  component: BlokComponentNode;
  prop: BlokComponentProp;
  onValue: (key: string, value: unknown) => void;
}) => {
  const handle = React.useMemo(() => ({component, key: prop.key, schema: ANY, prop}), [component, prop]);
  const value = useValue(handle);
  React.useEffect(() => onValue(prop.key, value), [onValue, prop.key, value]);
  return null;
};

/** One `on<Name>` prop, its callback kept by event name. */
const FrameEvent = ({
  component,
  prop,
  runners,
}: {
  component: BlokComponentNode;
  prop: BlokComponentProp;
  runners: React.RefObject<Map<string, Run>>;
}) => {
  const handle = React.useMemo(() => ({component, key: prop.key, schema: ANY, prop}), [component, prop]);
  const run = useEventAction(handle);
  React.useEffect(() => {
    const name = eventName(prop.key);
    if (run) runners.current.set(name, run);
    return () => {
      runners.current.delete(name);
    };
  }, [prop.key, run, runners]);
  return null;
};

/**
 * A frame asset run in a sandboxed iframe. Its own props go in as data (`props`), its
 * `on<Name>` props are what its events call; it never fetches and holds no token.
 */
export const FrameRender: BlokRender<Contracts['Frame']> = ({component}) => {
  const blok = useBlok(component, frameSchema);
  const sizing = useValue(blok.sizing) ?? 'content';
  const className = useValue(blok.className);
  const asset = useBlokAsset(component, 'source');
  const colorScheme = blokPlatform().useColorScheme();
  const travelling = useBlokRuntime(state => state.travelAt !== null);

  const own = React.useMemo(
    () => (component.props ?? []).filter(prop => !OWN.has(prop.key) && !UNIVERSAL_PROPS.has(prop.key)),
    [component],
  );
  const valueProps = React.useMemo(() => own.filter(prop => !isOpenEvent(prop.key)), [own]);
  const eventProps = React.useMemo(() => own.filter(prop => isOpenEvent(prop.key)), [own]);
  const events = React.useMemo(() => eventProps.map(prop => eventName(prop.key)), [eventProps]);
  const theme = React.useMemo(() => readTheme(colorScheme), [colorScheme]);

  const [values, setValues] = React.useState<Record<string, unknown>>({});
  const onValue = React.useCallback(
    (key: string, value: unknown) =>
      setValues(previous => (key in previous && Object.is(previous[key], value) ? previous : {...previous, [key]: value})),
    [],
  );
  const runners = React.useRef(new Map<string, Run>());

  const ready = asset?.status === 'ready' && asset.kind === 'FRAME' ? asset : null;
  const loadRef = React.useRef(ready?.load);
  loadRef.current = ready?.load;
  const ref = ready?.ref ?? null;
  const [target, setTarget] = React.useState<{src?: string; srcDoc?: string} | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const loads = React.useRef(0);

  React.useEffect(() => {
    setTarget(null);
    setProblem(null);
    const load = loadRef.current;
    if (!ref || !load) return;
    let gone = false;
    let release: (() => void) | undefined;
    verifiedBundle(ref, load)
      .then(html => blokPlatform().frameHost.load({ref, html}))
      .then(
        loaded => {
          if (gone) return loaded.release?.();
          release = loaded.release;
          loads.current = 0;
          setTarget({src: loaded.src, srcDoc: loaded.srcDoc});
        },
        (reason: unknown) => {
          if (!gone) setProblem(message(reason));
        },
      );
    return () => {
      gone = true;
      release?.();
    };
  }, [ref]);

  const frameRef = React.useRef<HTMLIFrameElement>(null);
  const portRef = React.useRef<MessagePort | null>(null);
  const [height, setHeight] = React.useState<number | null>(null);
  const latest = React.useRef({values, events, theme, travelling});
  latest.current = {values, events, theme, travelling};
  const budget = React.useRef({second: 0, count: 0});

  const post = React.useCallback((outgoing: FrameHostMessage) => portRef.current?.postMessage(outgoing), []);

  const receive = React.useCallback((data: unknown) => {
    if (!isRecord(data)) return;
    if (data.type === 'resize' && typeof data.height === 'number' && Number.isFinite(data.height)) {
      setHeight(Math.min(MAX_HEIGHT, Math.max(0, Math.ceil(data.height))));
      return;
    }
    if (data.type !== 'emit' || typeof data.name !== 'string' || latest.current.travelling) return;
    const second = Math.floor(Date.now() / 1000);
    if (budget.current.second !== second) budget.current = {second, count: 0};
    if (++budget.current.count > EVENTS_PER_SECOND) return;
    const run = runners.current.get(data.name);
    if (!run) {
      console.warn(`[blok] <Frame ${component.id}> emitted ${data.name}, which no ${eventProp(data.name)} takes`);
      return;
    }
    const payload = plainPayload(data.payload);
    if (!payload) {
      console.warn(`[blok] <Frame ${component.id}> emitted ${data.name} with a payload that is no JSON or over ${FRAME_MAX_PAYLOAD} bytes`);
      return;
    }
    run(payload.value);
  }, [component.id]);

  const onLoad = React.useCallback(() => {
    portRef.current?.close();
    portRef.current = null;
    loads.current += 1;
    // A second load is the frame navigating away from its bundle: it is stopped.
    if (loads.current > 1) {
      setTarget(null);
      setProblem('The frame left its bundle and was stopped.');
      return;
    }
    const frameWindow = frameRef.current?.contentWindow;
    if (!frameWindow) return;
    const channel = new MessageChannel();
    channel.port1.onmessage = event => receive(event.data);
    portRef.current = channel.port1;
    frameWindow.postMessage({type: FRAME_CONNECT, protocol: FRAME_PROTOCOL}, '*', [channel.port2]);
    const now = latest.current;
    post({type: 'init', protocol: FRAME_PROTOCOL, props: now.values, events: now.events, theme: now.theme, travelling: now.travelling});
  }, [post, receive]);

  React.useEffect(() => () => portRef.current?.close(), []);
  React.useEffect(() => void post({type: 'props', props: values}), [post, values]);
  React.useEffect(() => void post({type: 'events', events}), [events, post]);
  React.useEffect(() => void post({type: 'theme', theme}), [post, theme]);
  React.useEffect(() => void post({type: 'travelling', travelling}), [post, travelling]);

  const why =
    problem ??
    (asset === null
      ? 'It names no frame asset.'
      : asset.status === 'ready'
        ? asset.kind === 'FRAME'
          ? null
          : 'Its asset is not a frame.'
        : asset.status === 'awaited'
          ? 'Its bundle is not stored yet.'
          : asset.status === 'unknown'
            ? asset.reason
            : null);

  return (
    <div data-blok-frame={component.id} className={cn('relative w-full min-w-0', sizing === 'fill' && 'h-full', className)}>
      {valueProps.map(prop => (
        <FrameValue key={prop.key} component={component} prop={prop} onValue={onValue} />
      ))}
      {eventProps.map(prop => (
        <FrameEvent key={prop.key} component={component} prop={prop} runners={runners} />
      ))}
      {why ? (
        <div role="note" className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
          {why}
        </div>
      ) : target ? (
        <iframe
          ref={frameRef}
          key={ref ?? undefined}
          title={`Frame ${component.id}`}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          allow=""
          src={target.src}
          srcDoc={target.srcDoc}
          onLoad={onLoad}
          className="block w-full border-0"
          style={sizing === 'fill' ? {height: '100%'} : {height: height ?? DEFAULT_HEIGHT}}
        />
      ) : (
        <div className="animate-pulse rounded-md bg-muted" style={{height: DEFAULT_HEIGHT}} />
      )}
    </div>
  );
};

export const frameRenders = {Frame: FrameRender};
