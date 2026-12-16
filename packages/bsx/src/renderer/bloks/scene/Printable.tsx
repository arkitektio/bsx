import * as React from 'react';
import * as THREE from 'three';
import {printableSchema, type sceneContracts} from '../../../catalogs/parts/scene';
import {assetNamedBy, useBlokAsset} from '../../assets';
import {useBlok, useValue, type BlokRender} from '../../runtime';
import {useSceneOverlay} from './context';
import {useBlokSceneStill} from './host';

type Contracts = typeof sceneContracts;

/** Save `bytes` as `name` through the browser. */
const save = (bytes: Uint8Array, name: string) => {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
};

/** A part to make: its children drawn where they stand, and a card beside the scene to download its file. */
export const PrintableRender: BlokRender<Contracts['Printable']> = ({component, buildChild}) => {
  const blok = useBlok(component, printableSchema);
  const named = assetNamedBy(component, 'file');
  const label = useValue(blok.label) ?? named?.name ?? 'Part';
  const asset = useBlokAsset(component, 'file');
  const still = useBlokSceneStill();
  const [group, setGroup] = React.useState<THREE.Group | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const anchor = React.useCallback(() => group, [group]);

  const ready = asset?.status === 'ready' && asset.kind === 'CAD' ? asset : null;
  const download = React.useCallback(() => {
    if (!ready) return;
    setError(null);
    ready.load().then(
      bytes => save(bytes, named?.name ?? 'part'),
      (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)),
    );
  }, [named?.name, ready]);

  const why =
    asset === null
      ? 'It names no asset.'
      : asset.status === 'ready'
        ? asset.kind === 'CAD'
          ? null
          : 'Its file is not a CAD file.'
        : asset.status === 'loading'
          ? 'Loading…'
          : asset.status === 'awaited'
            ? 'Its file is not stored yet.'
            : asset.reason;
  const content = React.useMemo(
    () => (
      <div className="flex flex-col gap-1 text-xs">
        {ready ? (
          <button type="button" className="underline text-left" onClick={download}>
            Download the file to make it
          </button>
        ) : (
          <span>{why}</span>
        )}
        {error ? <span role="alert">{error}</span> : null}
      </div>
    ),
    [download, error, ready, why],
  );
  useSceneOverlay({visible: !still, anchor, title: label, content, mode: 'panel'});

  return (
    <group ref={setGroup}>
      {(component.children ?? []).map(child => (
        <React.Fragment key={child.id}>{buildChild(child.id)}</React.Fragment>
      ))}
    </group>
  );
};
