// @vitest-environment jsdom
import * as React from 'react';
import {cleanup, fireEvent, screen} from '@testing-library/react';
import {afterEach, describe, expect, it} from 'vitest';
import {BlokViewStateContext, viewStateOf} from '../viewState';
import {renderBlokDocument, testCatalog} from './testing';

/** A component's own state is kept in the host's view state, and shown again when the blok opens again. */

afterEach(cleanup);

const tabs = [
  {
    id: 'tabs',
    component: 'Tabs',
    props: [
      {key: 'defaultValue', static_value: 'one'},
      {key: 'children', static_value: ['tabs-list', 'panel-one', 'panel-two']},
    ],
    children: [
      {
        id: 'tabs-list',
        component: 'TabsList',
        props: [{key: 'children', static_value: ['trigger-one', 'trigger-two']}],
        children: [
          {id: 'trigger-one', component: 'TabsTrigger', props: [{key: 'value', static_value: 'one'}, {key: 'label', static_value: 'First'}]},
          {id: 'trigger-two', component: 'TabsTrigger', props: [{key: 'value', static_value: 'two'}, {key: 'label', static_value: 'Second'}]},
        ],
      },
      {
        id: 'panel-one',
        component: 'TabsContent',
        props: [{key: 'value', static_value: 'one'}, {key: 'children', static_value: ['body-one']}],
        children: [{id: 'body-one', component: 'Text', props: [{key: 'text', static_value: 'panel one'}]}],
      },
      {
        id: 'panel-two',
        component: 'TabsContent',
        props: [{key: 'value', static_value: 'two'}, {key: 'children', static_value: ['body-two']}],
        children: [{id: 'body-two', component: 'Text', props: [{key: 'text', static_value: 'panel two'}]}],
      },
    ],
  },
];

const dialog = [
  {
    id: 'dialog',
    component: 'Dialog',
    props: [{key: 'children', static_value: ['dialog-trigger', 'dialog-content']}],
    children: [
      {id: 'dialog-trigger', component: 'DialogTrigger', props: [{key: 'label', static_value: 'Open'}]},
      {
        id: 'dialog-content',
        component: 'DialogContent',
        props: [{key: 'children', static_value: ['dialog-title']}],
        children: [{id: 'dialog-title', component: 'DialogTitle', props: [{key: 'text', static_value: 'Inside'}]}],
      },
    ],
  },
];

const withViewState = (record: Record<string, unknown>) => ({
  wrap: (tree: React.ReactNode) => <BlokViewStateContext.Provider value={viewStateOf(record)}>{tree}</BlokViewStateContext.Provider>,
});

describe('view state', () => {
  it('opens a Tabs on the tab it was left on', () => {
    const record: Record<string, unknown> = {};
    const first = renderBlokDocument(testCatalog(), tabs, undefined, withViewState(record));
    fireEvent.mouseDown(screen.getByText('Second'), {button: 0});
    expect(screen.queryByText('panel two')).not.toBeNull();
    expect(record).toEqual({tabs: 'two'});
    // Still the component's own: nothing reaches the data model.
    expect(first.store.getState().runtimePathValues).toEqual({});
    first.unmount();

    renderBlokDocument(testCatalog(), tabs, undefined, withViewState(record));
    expect(screen.queryByText('panel two')).not.toBeNull();
    expect(screen.queryByText('panel one')).toBeNull();
  });

  it('keeps nothing without a view state', () => {
    const first = renderBlokDocument(testCatalog(), tabs);
    fireEvent.mouseDown(screen.getByText('Second'), {button: 0});
    first.unmount();

    renderBlokDocument(testCatalog(), tabs);
    expect(screen.queryByText('panel one')).not.toBeNull();
  });

  it('drops a kept value through the control parse (a stale record of another type)', () => {
    renderBlokDocument(testCatalog(), tabs, undefined, withViewState({tabs: 2}));
    // `2` parses to the string "2": no tab has that value, so no panel shows; it never throws.
    expect(screen.queryByText('panel one')).toBeNull();
  });

  it('never reopens an overlay', () => {
    const record: Record<string, unknown> = {};
    const first = renderBlokDocument(testCatalog(), dialog, undefined, withViewState(record));
    fireEvent.click(screen.getByText('Open'));
    expect(screen.queryByText('Inside')).not.toBeNull();
    expect(record).toEqual({});
    first.unmount();

    renderBlokDocument(testCatalog(), dialog, undefined, withViewState(record));
    expect(screen.queryByText('Inside')).toBeNull();
  });
});
