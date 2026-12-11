import { portDescription, portLabel } from "../../engine/portPresentation";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "../../../vendor/core/ui/form";
import { Input } from "../../../vendor/core/ui/input";
import { type InputWidgetProps } from "../../engine/types";
import { OPEN_IDENTIFIER, pathToName } from "../../engine/utils";
import { useFormContext } from "react-hook-form";

/**
 * STRUCTURE fallback (no search widget declared): a plain id input that still
 * stores the canonical `{ __identifier, object }` value the schema and the
 * server expect, instead of a bare string.
 */
export const StructureWidget = (props: InputWidgetProps) => {
  const form = useFormContext();
  const open = props.port.identifier === OPEN_IDENTIFIER;

  return (
    <FormField
      control={form.control}
      name={pathToName(props.path)}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{portLabel(props.port)}</FormLabel>
          <FormControl>
            {(() => {
              const current =
                field.value && typeof field.value === "object"
                  ? (field.value as { __identifier?: unknown; object?: unknown })
                  : {};
              // An open port (`*`) takes any structure: its kind is asked for too.
              const identifier = open
                ? typeof current.__identifier === "string"
                  ? current.__identifier
                  : ""
                : props.port.identifier;
              const object = String(current.object ?? "");
              const set = (nextIdentifier: string | null | undefined, nextObject: string) =>
                field.onChange(
                  nextObject === "" ? undefined : { __identifier: nextIdentifier, object: nextObject },
                );
              return (
                <div className="flex gap-2">
                  {open && (
                    <Input
                      placeholder="@package/key"
                      value={identifier ?? ""}
                      onChange={(e) => set(e.target.value, object)}
                      className="text-foreground"
                    />
                  )}
                  <Input
                    placeholder={`Id of the ${(!open && identifier) || "structure"}`}
                    value={object}
                    onChange={(e) => set(identifier, e.target.value)}
                    onBlur={field.onBlur}
                    name={field.name}
                    className="text-foreground"
                  />
                </div>
              );
            })()}
          </FormControl>
          <FormDescription>{portDescription(props.port, props.widget)}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );
};
