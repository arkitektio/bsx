// @vitest-environment jsdom
import {act, cleanup, waitFor} from '@testing-library/react';
import {afterEach, expect, it, vi} from 'vitest';
import {FRAME_CONNECT, FRAME_CSP} from '../../frame/protocol';
import {BlokAssetHostProvider, type BlokAsset} from '../assets';
import type {BlokResolvedAgentCall} from '../runtime';
import {renderBsx, testCatalog} from './testing';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const BUNDLE = new TextEncoder().encode('<!doctype html><html><body>plot</body></html>');

const refOf = async (bytes: Uint8Array): Promise<string> => {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return `sha256:${[...digest].map(byte => byte.toString(16).padStart(2, '0')).join('')}`;
};

it('hands a frame its own props and runs the on<Name> its events name', async () => {
  const channels: MessageChannel[] = [];
  const connected: unknown[] = [];
  const Real = MessageChannel;
  vi.stubGlobal(
    'MessageChannel',
    class extends Real {
      constructor() {
        super();
        channels.push(this);
      }
    },
  );
  vi.spyOn(HTMLIFrameElement.prototype, 'contentWindow', 'get').mockReturnValue({
    postMessage: (message: unknown) => void connected.push(message),
  } as unknown as Window);
  const asset: BlokAsset = {status: 'ready', ref: await refOf(BUNDLE), kind: 'FRAME', load: async () => BUNDLE};
  const host = {useAsset: () => asset};
  const {store} = renderBsx(
    testCatalog(),
    '<Frame source={self.assets.plot} cells={picked} onPick={deps.stage.set(x: event.id)} />',
    {picked: [1, 2]},
    {wrap: children => <BlokAssetHostProvider value={host}>{children}</BlokAssetHostProvider>},
  );
  const calls: BlokResolvedAgentCall[] = [];
  act(() => store.getState().setDispatchAction(call => void calls.push(call)));

  const iframe = await waitFor(() => {
    const found = document.querySelector('iframe');
    if (!found) throw new Error('no frame yet');
    return found;
  });
  expect(document.querySelector('[data-blok-error]')).toBeNull();
  expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
  expect(iframe.getAttribute('srcdoc')).toContain(`content="${FRAME_CSP}"`);

  // The frame's side: the port it is handed on load, what it is told, an emit.
  const port = await waitFor(() => {
    if (!channels[0]) throw new Error('not connected yet');
    return channels[0].port2;
  });
  expect(connected).toEqual([{type: FRAME_CONNECT, protocol: 1}]);
  const told: unknown[] = [];
  port.onmessage = event => void told.push(event.data);
  await waitFor(() => expect(told[0]).toMatchObject({type: 'init', props: {cells: [1, 2]}, events: ['pick']}));

  port.postMessage({type: 'emit', name: 'pick', payload: {id: 7}});
  await waitFor(() => expect(calls).toEqual([{dependency: 'stage', operation: 'set', arguments: {x: 7}}]));
  port.close();
});
