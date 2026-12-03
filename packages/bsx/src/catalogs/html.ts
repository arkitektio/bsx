import {BASE_CATALOG_REF, defineBlokCatalog} from '../renderer/runtime/catalog';
import {parts} from './parts';
import {keyEvents} from './props';

/** The `html` family of the base catalog. */
export const htmlCatalog = defineBlokCatalog({
  name: "html",
  partOf: BASE_CATALOG_REF,
  description: "Plain containers that translate directly to React Native: div (View), p and span (Text).",
  components: {
    div: {...parts.div, events: keyEvents},
    p: {...parts.p, textProp: "text", events: keyEvents},
    span: {...parts.span, textProp: "text", events: keyEvents},
  },
});
