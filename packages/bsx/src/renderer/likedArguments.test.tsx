// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it} from 'vitest';
import BlokRenderer from './BlokRenderer';
import {parseBsx} from '../bsx/parse';
import {testCatalog} from './bloks/testing';
import type {BlokResolvedAgentCall} from './runtime/types';

afterEach(cleanup);

const mount = (source: string) => {
  const dispatched: BlokResolvedAgentCall[] = [];
  render(<BlokRenderer catalog={testCatalog()} uiComponents={[parseBsx(source).tree]} dispatchAction={action => void dispatched.push(action)} />);
  return dispatched;
};

describe('a local made for an argument', () => {
  it('fills the argument a call leaves out, and only that one', () => {
    const dispatched = mount(
      '<Blok kind="agent" context="panel"><local name="speed" like="self.move.speed" default={3} /><local name="to" like="self.move.to" default={1} /><Button onClick={self.move(to: 9)}>Go</Button></Blok>',
    );
    fireEvent.click(screen.getByText('Go'));
    expect(dispatched.map(action => action.arguments)).toEqual([{to: 9, speed: 3}]);
  });

  it('fills nothing for another action', () => {
    const dispatched = mount(
      '<Blok kind="agent" context="panel"><local name="speed" like="self.move.speed" default={3} /><Button onClick={self.stop()}>Stop</Button></Blok>',
    );
    fireEvent.click(screen.getByText('Stop'));
    expect(dispatched.map(action => action.arguments)).toEqual([{}]);
  });
});
