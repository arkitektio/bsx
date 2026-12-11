import { portHost } from "../../host";
import { type ReturnWidgetProps } from "../../engine/types";
import { structureIdentifier } from "../../engine/utils";

export const DelegatingStructureWidget = (props: ReturnWidgetProps) => {
  // An open port (`*`): the value says what it is.
  const identifier = structureIdentifier(props.port, props.value);
  const Widget = portHost().useDisplayComponent(identifier ?? "");

  const value = props.value;
  const object =
    value != null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>).object
      : undefined;

  if (object == null) {
    return <div className="text-xs"> No Value received {identifier}</div>;
  }

  if (!identifier) return <div className="text-xs"> {String(object)}</div>;

  return <Widget id={String(object)} small={true} identifier={identifier} />;
};
