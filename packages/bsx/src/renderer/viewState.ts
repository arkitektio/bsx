import * as React from 'react';

/**
 * What a blok's components hold for themselves while it is shown — the tab a
 * `Tabs` is on, the items an `Accordion` has open, the text in an unbound
 * input — kept by the host so that opening the blok again where it was left
 * (Back to a page) shows it as it was.
 *
 * Unlike `persist` (`./persist.ts`) this is not the author's business and
 * reaches no storage: the host decides how long it keeps a value (one history
 * entry, one session) and the blok declares nothing. A component's value is
 * keyed by its runtime id (`runtimeIdOf`: its node id plus one `@<item key>`
 * per enclosing foreach), so each item of a foreach keeps its own.
 *
 * Only state a component owns is kept here: a value given by `value` or a
 * `bind` path is the blok's, and goes where the blok keeps it. Overlays
 * (dialogs, popovers) keep nothing: Back reopening a dialog would surprise.
 */
export type BlokViewStateStore = {
  /** What was kept for `key`, or undefined. */
  read: (key: string) => unknown;
  write: (key: string, value: unknown) => void;
};

/** Where components keep their own view state; absent: they keep nothing. */
export const BlokViewStateContext = React.createContext<BlokViewStateStore | null>(null);

/** A plain view-state store over a record (the host keeps the record). */
export const viewStateOf = (record: Record<string, unknown>): BlokViewStateStore => ({
  read: key => record[key],
  write: (key, value) => {
    record[key] = value;
  },
});
