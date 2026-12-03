import {BlokPropSchemas, markBindSchema, markPortSchema, markStructureSchema} from '../renderer/runtime/schemas';
import {ITEM_KEY, TEXT_PORT, type SpecPort} from '../spec/ports';
import type {BlokEventField} from '../renderer/runtime/components';
import * as z from 'zod';

/**
 * The prop-schema vocabulary every blok in the catalog is built from.
 *
 * Two rules hold across this file:
 *
 * 1. **Everything carries `.describe()`.** `componentInput` in
 *    `rekuest/catalog/uiCatalogInput.ts` publishes `schema.description` for the
 *    component and every prop, so these strings are the authoring
 *    documentation the server hands back to whoever writes a blok payload.
 * 2. **Action props go through `actionProp`.** `.describe()` *clones* a zod
 *    schema, and the action brand lives in a `WeakSet` keyed by the schema
 *    object (`runtime/schemas.ts`), so describing a branded schema directly
 *    would silently turn a click handler back into a value prop. `actionProp`
 *    describes the `.optional()` wrapper instead, which keeps the brand
 *    reachable through `unwrapSchema`.
 */

/** A click/change handler. Always build action props with this. */
export const actionProp = (description: string) =>
  BlokPropSchemas.Action.optional().describe(description);

/** What `onKeyDown` / `onKeyUp` are called with. */
export const keyEventFields: readonly BlokEventField[] = [
  {key: 'key', port: {kind: 'STRING'}, description: 'The key, as the browser names it (Enter, Escape, a).'},
  {key: 'shift', port: {kind: 'BOOL'}, description: 'Shift was held.'},
  {key: 'ctrl', port: {kind: 'BOOL'}, description: 'Control was held.'},
  {key: 'alt', port: {kind: 'BOOL'}, description: 'Alt was held.'},
  {key: 'meta', port: {kind: 'BOOL'}, description: 'Meta (Cmd) was held.'},
];

export const keyEventProps = {
  onKeyDown: actionProp('Runs when a key goes down while it, or something in it, has focus. Arguments may read event.key, event.shift, event.ctrl, event.alt, event.meta.'),
  onKeyUp: actionProp('Runs when a key comes up while it, or something in it, has focus. Arguments may read event.key and the modifiers.'),
  keys: z
    .string()
    .optional()
    .describe('The keys onKeyDown and onKeyUp run for, space-separated as the browser names them (`Enter Escape`); every key when left out.'),
};
export const focusEventProps = {
  onFocus: actionProp('Runs when it, or something in it, gains focus.'),
  onBlur: actionProp('Runs when focus leaves it.'),
};
export const pointerEventProps = {
  onPointerEnter: actionProp('Runs when the pointer enters it.'),
  onPointerLeave: actionProp('Runs when the pointer leaves it.'),
};
/** The events of a plain element (`div`, `p`, `span`). */
export const elementEventProps = {
  onClick: actionProp('Runs when it is clicked.'),
  onDoubleClick: actionProp('Runs when it is double-clicked.'),
  onContextMenu: actionProp('Runs on a right click (the browser menu stays closed).'),
  ...pointerEventProps,
  ...focusEventProps,
  ...keyEventProps,
  onVisible: actionProp('Runs each time it scrolls into view: at the end of a list, it fetches more.'),
};
export const keyEvents = {onKeyDown: keyEventFields, onKeyUp: keyEventFields};

export const describedString = (description: string) =>
  z.string().optional().describe(description);

export const sizeSchema = z
  .string()
  .optional()
  .describe('CSS length, e.g. "12rem" or "100%".');

export const spacingSchema = z
  .string()
  .optional()
  .describe('CSS spacing value, e.g. "0.5rem".');

export const boolSchema = z.boolean().optional();
export const numberSchema = z.number().optional();

export const classNameSchema = z
  .string()
  .optional()
  .describe('Extra Tailwind classes appended to the element.');

export const flexDirectionSchema = z
  .enum(['row', 'column'])
  .optional()
  .describe('Main axis direction.');

export const justifySchema = z
  .enum(['start', 'center', 'end', 'between', 'around', 'evenly'])
  .optional()
  .describe('Distribution along the main axis.');

export const alignSchema = z
  .enum(['start', 'center', 'end', 'stretch', 'baseline'])
  .optional()
  .describe('Alignment across the cross axis.');

export const overflowSchema = z
  .enum(['visible', 'hidden', 'auto', 'scroll'])
  .optional()
  .describe('Overflow behaviour.');

export const textToneSchema = z
  .enum(['default', 'muted', 'destructive', 'success'])
  .optional()
  .describe('Semantic text colour.');

export const textSizeSchema = z
  .enum(['xs', 'sm', 'base', 'lg'])
  .optional()
  .describe('Text size step.');

export const textWeightSchema = z
  .enum(['regular', 'medium', 'semibold', 'bold'])
  .optional()
  .describe('Font weight.');

export const textAlignSchema = z
  .enum(['start', 'center', 'end'])
  .optional()
  .describe('Horizontal text alignment.');

export const headingLevelSchema = z
  .enum(['h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
  .optional()
  .describe('Heading level, which also sets the type scale.');

export const badgeVariantSchema = z
  .enum(['default', 'secondary', 'destructive', 'outline', 'ghost', 'link'])
  .optional()
  .describe('Badge appearance.');

export const buttonVariantSchema = z
  .enum([
    'default',
    'outline',
    'secondary',
    'ghost',
    'destructive',
    'link',
    'primary',
    'borderless',
  ])
  .optional()
  .describe('Button appearance. "primary" maps to default, "borderless" to ghost.');

export const buttonSizeSchema = z
  .enum(['default', 'xs', 'sm', 'lg', 'icon', 'icon-xs', 'icon-sm', 'icon-lg'])
  .optional()
  .describe('Button size.');

export const orientationSchema = z
  .enum(['horizontal', 'vertical'])
  .optional()
  .describe('Orientation.');

export const sideSchema = z
  .enum(['top', 'right', 'bottom', 'left'])
  .optional()
  .describe('Which edge the surface is anchored to.');

export const alignmentSchema = z
  .enum(['start', 'center', 'end'])
  .optional()
  .describe('Alignment of the surface against its trigger.');

export const childDescriptorSchema = z.union([
  z.string(),
  z.object({
    id: z.string(),
    basePath: z.string().optional(),
  }),
]);

export const childListSchema = z
  .array(childDescriptorSchema)
  .optional()
  .describe('Ids of child components to render here.');

/** Text, a single child id, or a list of child ids — used by inline elements. */
export const contentSchema = z
  .union([
    BlokPropSchemas.DynamicString,
    childDescriptorSchema,
    z.array(childDescriptorSchema),
  ])
  .optional()
  .describe('Inline text, a child component id, or a list of child ids.');

export const childSchema = BlokPropSchemas.ComponentId.optional().describe(
  'Id of a single child component to render here.',
);

/**
 * A control's `bind`: the local (or field of one) it writes, `bind={iterations}`.
 * The prop resolves to the *path*, not the value: `useBinding(path)` reads and writes it.
 */
export const bindSchema = markBindSchema(
  z.string().optional().describe('The local (or a path below one) this control reads and writes: bind={name}.'),
);

/**
 * A reference to one object of some module, the shape structure ports carry.
 * Nullish: an unset state field or form value is `null`, not absent.
 */
export const structureValueSchema = markStructureSchema(
  z.object({
    object: z.union([z.string(), z.number()]),
    __identifier: z.string(),
  }),
  '*',
)
  .nullish()
  .describe('A structure reference: {"object": "<id>", "__identifier": "@mikro/arraydataset"}.');

export const disabledSchema = BlokPropSchemas.DynamicBoolean.optional().describe(
  'Disables the control.',
);

export const checksSchema = BlokPropSchemas.Checks.describe(
  'Guards that must all pass before the control is enabled.',
);

/** Layout props shared by every box-like blok. */
export const layoutFields = {
  gap: spacingSchema,
  padding: spacingSchema,
  margin: spacingSchema,
  width: sizeSchema,
  minWidth: sizeSchema,
  maxWidth: sizeSchema,
  height: sizeSchema,
  minHeight: sizeSchema,
  maxHeight: sizeSchema,
  background: BlokPropSchemas.DynamicString.optional().describe('CSS background value.'),
  color: BlokPropSchemas.DynamicString.optional().describe('CSS text colour.'),
  borderColor: BlokPropSchemas.DynamicString.optional().describe('CSS border colour.'),
  radius: sizeSchema.describe('CSS border radius.'),
  overflow: overflowSchema,
  grow: numberSchema.describe('flex-grow.'),
  shrink: numberSchema.describe('flex-shrink.'),
};

/** Presentation props shared by every text-bearing blok. */
export const textFields = {
  tone: textToneSchema,
  size: textSizeSchema,
  weight: textWeightSchema,
  align: textAlignSchema,
  mono: boolSchema.describe('Render in the monospace face.'),
  italic: boolSchema.describe('Render italic.'),
  truncate: boolSchema.describe('Truncate to a single line with an ellipsis.'),
};

/** What an accordion or a toggle group has open or pressed: one value, or a list when multiple. */
export const openValuesSchema = z.union([z.string(), z.array(z.string())]);

/** A 4x4 affine matrix as four rows. */
export const matrixSchema = z.array(z.array(z.number()));

const listOf = (item: SpecPort): SpecPort => ({kind: 'LIST', children: [{key: ITEM_KEY, ...item}]});
const dictOf = (item: SpecPort): SpecPort => ({kind: 'DICT', children: [{key: ITEM_KEY, ...item}]});
const FLOAT: SpecPort = {kind: 'FLOAT'};

/** A matrix as four rows, read leniently: a malformed one is the identity. */
export const MATRIX_PORT: SpecPort = listOf(listOf(FLOAT));
/** Dependency keys, in order. */
export const KEYS_PORT: SpecPort = listOf({kind: 'STRING'});
/** A number, or a quantity (`{magnitude, unit}`) that is converted. */
export const AMOUNT_PORT: SpecPort = {
  kind: 'UNION',
  children: [
    {key: '0', kind: 'FLOAT'},
    {key: '1', kind: 'DICT', children: [{key: 'magnitude', kind: 'FLOAT'}, {key: 'unit', kind: 'STRING'}]},
  ],
};
/** A value per joint name. */
export const JOINTS_PORT: SpecPort = dictOf(FLOAT);
/** One number for all joints, or one per joint name. */
export const PER_JOINT_PORT: SpecPort = {kind: 'UNION', children: [{key: '0', ...FLOAT}, {key: '1', ...JOINTS_PORT}]};
/** What a blok reads of a task record: its scalar fields (a DICT, so a record path fits). */
export const TASK_PORT: SpecPort = {
  kind: 'DICT',
  children: [
    {key: 'id', kind: 'STRING', nullable: true},
    {key: 'status', kind: 'STRING', choices: ['idle', 'queued', 'running', 'asking', 'paused', 'done', 'failed', 'cancelled'].map(value => ({value}))},
    {key: 'running', kind: 'BOOL'},
    {key: 'paused', kind: 'BOOL'},
    {key: 'done', kind: 'BOOL'},
    {key: 'failed', kind: 'BOOL'},
    {key: 'progress', kind: 'INT'},
    {key: 'message', kind: 'STRING', nullable: true},
    {key: 'error', kind: 'STRING', nullable: true},
  ],
};
/** Values of GraphQL variables: scalars, ids, lists of ids, structures. */
export const VARIABLES_PORT: SpecPort = dictOf({
  kind: 'UNION',
  nullable: true,
  children: [
    ...(TEXT_PORT.children ?? []),
    {key: '4', ...listOf({kind: 'STRING'})},
    {key: '5', kind: 'STRUCTURE', identifier: '*'},
  ],
});
/** Chart rows: a category label and numbers by series key. */
export const CHART_ROWS_PORT: SpecPort = listOf(dictOf({kind: 'UNION', nullable: true, children: [{key: '0', kind: 'STRING'}, {key: '1', ...FLOAT}]}));

/** `schema` as it parses, published as `port`: a value the renderer reads leniently. Mark last: `.refine()`/`.describe()` clone. */
export const typedAs = <TSchema extends z.ZodTypeAny>(schema: TSchema, port: SpecPort): TSchema => markPortSchema(schema, port);
