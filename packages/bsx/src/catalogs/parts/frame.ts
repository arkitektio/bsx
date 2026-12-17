import * as z from 'zod';
import type {BlokComponentContracts} from '../../renderer/runtime/catalog';
import {classNameSchema} from '../props';

/** A sandboxed web bundle. */

export const frameSchema = z
  .object({
    source: z
      .string()
      .describe('The bundle to run: a frame asset its app registered (one self-contained HTML file), as in `{self.assets.cell_plot}`.'),
    sizing: z
      .enum(['content', 'fill'])
      .optional()
      .describe('content: as tall as the bundle says it is (the default); fill: as large as its parent.'),
    className: classNameSchema,
  })
  .describe(
    'Runs a frame asset sandboxed. Every other prop is handed to it as data; an on<Name> prop is the callback it calls as <name> (onDoThis: doThis), with its payload as event.',
  );

export const frameContracts = {
  Frame: {openProps: true, propKinds: {source: 'ASSET'}, schema: frameSchema},
} satisfies BlokComponentContracts;
