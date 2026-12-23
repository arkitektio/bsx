import { type AssignWidgetFragment, PortKind } from "../rekuest";
import { FollowValue } from "../engine/useFollowValue";
import { cn } from "../../vendor/core/util/utils";
import { type InputWidgetProps, type Port, type PortOptions } from "../engine/types";
import { useWidgetRegistry } from "../engine/WidgetsContext";
import React, { useMemo } from "react";

// Child ports are Apollo-cache-stable objects; the "Port"-typed view of one is
// memoized so nested widgets get a stable `port` prop and can bail out of
// re-renders.
const portCache = new WeakMap<object, Port>();

export const asChildPort = (child: object): Port => {
  const cached = portCache.get(child);
  if (cached) return cached;
  const port = { ...child, __typename: "Port" } as unknown as Port;
  portCache.set(child, port);
  return port;
};

type ChildWidgetProps = {
  child: object;
  /** Dot-joined react-hook-form path of the child's field (stable string). */
  pathKey: string;
  parentKind: PortKind;
  bound?: string;
  options?: PortOptions;
  /** Replaces the default top margin, e.g. a grid span in a model. */
  className?: string;
};

/**
 * Renders a nested port (list item, dict value, union variant, model field)
 * the same way `ArgsContainer` renders a top-level one: through the registry.
 */
export const ChildWidget = React.memo(function ChildWidget({
  child,
  pathKey,
  parentKind,
  bound,
  options,
  className,
}: ChildWidgetProps) {
  const { registry } = useWidgetRegistry();
  const port = asChildPort(child);
  const path = useMemo(() => pathKey.split("."), [pathKey]);
  const Widget = registry.getInputWidgetForPort(port);
  const widgetProps: InputWidgetProps = {
    port,
    parentKind,
    widget: port.widget as unknown as AssignWidgetFragment,
    bound,
    options,
    path,
  };

  return (
    <div className={cn("relative", className ?? "mt-2")}>
      <Widget {...widgetProps} />
      <FollowValue followValue={port.widget?.followValue} path={path} />
    </div>
  );
});
