import * as React from 'react';
import type {z} from 'zod';
import {flushCallbacks, useEventAction, useValue, type BlokPropHandle} from '../../runtime/hooks';
import type {BlokComponentNode} from '../../runtime/types';

type Handle = BlokPropHandle<z.ZodTypeAny> | undefined;

/** The handles an element may carry events on; a missing one is no event. */
export type ElementEventHandles = Partial<
  Record<
    | 'onClick'
    | 'onDoubleClick'
    | 'onContextMenu'
    | 'onPointerEnter'
    | 'onPointerLeave'
    | 'onFocus'
    | 'onBlur'
    | 'onKeyDown'
    | 'onKeyUp'
    | 'onVisible'
    | 'keys',
    Handle
  >
>;

export type ElementEventProps = {
  onClick?: () => void;
  onDoubleClick?: () => void;
  onContextMenu?: (event: React.MouseEvent) => void;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  onFocus?: () => void;
  onBlur: () => void;
  onKeyDown?: (event: React.KeyboardEvent) => void;
  onKeyUp?: (event: React.KeyboardEvent) => void;
  ref?: (element: Element | null) => void;
  /** Set when key or focus events need a plain element to take focus. */
  tabIndex?: number;
};

const keyPayload = (event: React.KeyboardEvent) => ({
  key: event.key,
  shift: event.shiftKey,
  ctrl: event.ctrlKey,
  alt: event.altKey,
  meta: event.metaKey,
});

/** Whether `keys` (`Enter Escape`) lets `key` through; every key when unset. */
const keyMatches = (keys: unknown, key: string): boolean => {
  if (typeof keys !== 'string' || !keys.trim()) return true;
  return keys.split(/\s+/).some(wanted => wanted === key || wanted.toLowerCase() === key.toLowerCase());
};

/**
 * DOM handlers for an element's blok events (`onClick`, `onKeyDown keys="Enter"`, `onVisible`,
 * ...). A blur also runs callbacks waiting for it (`debounce="blur"`). `focusable` gives a
 * plain element a tab stop when it listens for keys or focus.
 */
export const useElementEvents = (
  component: BlokComponentNode,
  handles: ElementEventHandles,
  {focusable = false}: {focusable?: boolean} = {},
): ElementEventProps => {
  const click = useEventAction(handles.onClick);
  const doubleClick = useEventAction(handles.onDoubleClick);
  const contextMenu = useEventAction(handles.onContextMenu);
  const enter = useEventAction(handles.onPointerEnter);
  const leave = useEventAction(handles.onPointerLeave);
  const focus = useEventAction(handles.onFocus);
  const blur = useEventAction(handles.onBlur);
  const keyDown = useEventAction(handles.onKeyDown);
  const keyUp = useEventAction(handles.onKeyUp);
  const visible = useEventAction(handles.onVisible);
  const keys = useValue(handles.keys);
  const observer = React.useRef<IntersectionObserver | null>(null);

  const ref = React.useCallback(
    (element: Element | null) => {
      observer.current?.disconnect();
      observer.current = null;
      if (!element || !visible || typeof IntersectionObserver === 'undefined') return;
      let shown = false;
      observer.current = new IntersectionObserver(entries => {
        const now = entries.some(entry => entry.isIntersecting);
        if (now && !shown) visible();
        shown = now;
      });
      observer.current.observe(element);
    },
    [visible],
  );
  React.useEffect(() => () => observer.current?.disconnect(), []);

  return {
    onClick: click ? () => click() : undefined,
    onDoubleClick: doubleClick ? () => doubleClick() : undefined,
    onContextMenu: contextMenu
      ? event => {
          event.preventDefault();
          contextMenu();
        }
      : undefined,
    onPointerEnter: enter ? () => enter() : undefined,
    onPointerLeave: leave ? () => leave() : undefined,
    onFocus: focus ? () => focus() : undefined,
    onBlur: () => {
      flushCallbacks(component);
      blur?.();
    },
    onKeyDown: keyDown
      ? event => {
          if (keyMatches(keys, event.key)) keyDown(keyPayload(event));
        }
      : undefined,
    onKeyUp: keyUp
      ? event => {
          if (keyMatches(keys, event.key)) keyUp(keyPayload(event));
        }
      : undefined,
    ref: visible ? ref : undefined,
    tabIndex: focusable && (keyDown || keyUp || focus || blur) ? 0 : undefined,
  };
};
