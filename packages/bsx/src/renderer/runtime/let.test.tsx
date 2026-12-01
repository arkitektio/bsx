// @vitest-environment jsdom
import {act, cleanup, screen} from '@testing-library/react';
import {afterEach, describe, expect, it} from 'vitest';
import {renderBsx, testCatalog} from '../bloks/testing';

afterEach(cleanup);

const render = (source: string, state?: unknown) => renderBsx(testCatalog(), source, state);
const PANEL = '<Blok kind="agent" context="panel">';

describe('<let>', () => {
  it('names a value, recomputed as what it reads changes', () => {
    const {store} = render(`${PANEL}<let name="pct" value={done * 100 / total} /><Text>{pct}%</Text></Blok>`, {done: 1, total: 4});
    expect(screen.queryByText('25%')).not.toBeNull();
    act(() => store.getState().setRuntimeValue('done', 2));
    expect(screen.queryByText('50%')).not.toBeNull();
  });

  it('reads the locals and the lets above it', () => {
    render(`${PANEL}<local name="a" default={2} /><let name="b" value={a * 3} /><let name="c" value={b + 1} /><Text>{c}</Text></Blok>`);
    expect(screen.queryByText('7')).not.toBeNull();
  });

  it('is one per foreach item', () => {
    render(`${PANEL}<foreach items={xs} let="x" key={x}><let name="twice" value={x * 2} /><Text>{twice}</Text></foreach></Blok>`, {xs: [1, 5]});
    expect(screen.queryByText('2')).not.toBeNull();
    expect(screen.queryByText('10')).not.toBeNull();
  });
});
