import * as React from 'react';
import * as THREE from 'three';
import {toMatrix4} from '../../../vendor/core/model/affine';
import {anchorSchema, type sceneContracts} from '../../../catalogs/parts/scene';
import {useBlok, useValue, type BlokRender} from '../../runtime';
import {useOuterModel, useSceneNotice} from './context';
import {useBlokSceneAnchors} from './host';

/**
 * A named point, handed to the host (`BlokSceneAnchorsProvider`) as an object that moves with
 * the node it is on. It draws nothing: what stands there is the host's.
 */
export const AnchorRender: BlokRender<(typeof sceneContracts)['Anchor']> = ({component}) => {
  const blok = useBlok(component, anchorSchema);
  const name = useValue(blok.name);
  const named = useValue(blok.node);
  const matrixKey = JSON.stringify(useValue(blok.matrix) ?? null);
  const model = useOuterModel();
  const report = useBlokSceneAnchors();
  const [home, setHome] = React.useState<THREE.Group | null>(null);
  const node = named ? model?.instance.nodes.get(named) : (model?.instance.root ?? home);
  useSceneNotice(
    named && !node ? 'Unknown node' : null,
    model ? `The model has no node '${named}'.` : `The anchor '${name}' names a node, but stands in no model.`,
  );
  React.useEffect(() => {
    if (!node || !name) return;
    const point = new THREE.Group();
    toMatrix4(JSON.parse(matrixKey)).decompose(point.position, point.quaternion, point.scale);
    node.add(point);
    report(name, point);
    return () => {
      report(name, null);
      node.remove(point);
    };
  }, [matrixKey, name, node, report]);
  return model ? null : <group ref={setHome} />;
};
