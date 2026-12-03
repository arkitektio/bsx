import * as React from 'react';
import {runtimeIdOf, useBinding, useBlokItemKeys} from '../../runtime';
import {BlokViewStateContext} from '../../viewState';

/**
 * The `bind` / `value` / `defaultValue` triad every form control shares.
 *
 * Ownership of the value is decided in exactly one place:
 *
 * - an explicit `value` prop wins and makes the control controlled;
 * - otherwise a `bind` path makes it controlled against the data model, and
 *   stays controlled even while the path is still empty (falling back to
 *   `defaultValue`), so the control never flips from uncontrolled to
 *   controlled mid-life;
 * - with neither, the control is uncontrolled and holds its own state; given
 *   `remember` (its node id), that state is kept in the host's view state
 *   (`../../viewState.ts`), so the blok opened again where it was left shows
 *   it as it was.
 *
 * `setValue` always writes through to the binding when there is one. Callers
 * fire their change action *after* it, so an action argument reading the bound
 * path — or `event.value` — sees the new value.
 */
export type ControlledValue<T> = {
  value: T;
  setValue: (next: T) => void;
  isBound: boolean;
};

export const useControlledValue = <T,>(options: {
  bind: string | undefined;
  value: T | undefined;
  defaultValue: T | undefined;
  fallback: T;
  /** Coerces a raw data-model value into the control's value type. */
  parse: (raw: unknown) => T;
  /** The node id the control's own state is kept under in the host's view state; none: it keeps nothing. */
  remember?: string;
}): ControlledValue<T> => {
  const {bind, defaultValue, fallback, parse, value, remember} = options;
  const binding = useBinding(bind);
  const viewState = React.useContext(BlokViewStateContext);
  const itemKeys = useBlokItemKeys();
  const keptAs = viewState && remember !== undefined ? runtimeIdOf(remember, itemKeys) : null;
  const [localValue, setLocalValue] = React.useState<T>(() => {
    const kept = keptAs !== null ? viewState?.read(keptAs) : undefined;
    return kept !== undefined ? parse(kept) : (defaultValue ?? fallback);
  });

  const boundValue = binding
    ? binding.value == null
      ? (defaultValue ?? fallback)
      : parse(binding.value)
    : undefined;

  const controlledValue = value !== undefined ? value : boundValue;
  const isControlled = controlledValue !== undefined;

  const setValue = React.useCallback(
    (next: T) => {
      if (!isControlled) {
        setLocalValue(next);
        if (keptAs !== null) viewState?.write(keptAs, next);
      }

      binding?.setValue(next);
    },
    [binding, isControlled, keptAs, viewState],
  );

  return {
    value: isControlled ? controlledValue : localValue,
    setValue,
    isBound: Boolean(binding),
  };
};

export const asString = (raw: unknown): string => (raw == null ? '' : String(raw));

export const asBoolean = (raw: unknown): boolean => raw === true || raw === 'true';

export const asNumber = (raw: unknown): number => {
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
};

export type StructureValue = {object: string; __identifier: string};

/** A structure reference, or `null` for anything that is not one. */
export const asStructure = (raw: unknown): StructureValue | null => {
  if (raw == null || typeof raw !== 'object') {
    return null;
  }

  const {object, __identifier} = raw as {object?: unknown; __identifier?: unknown};
  if ((typeof object !== 'string' && typeof object !== 'number') || object === '') {
    return null;
  }

  return typeof __identifier === 'string' && __identifier ? {object: String(object), __identifier} : null;
};

export const asStringList = (raw: unknown): string[] => {
  if (Array.isArray(raw)) {
    return raw.map(asString);
  }

  return raw == null || raw === '' ? [] : [asString(raw)];
};
