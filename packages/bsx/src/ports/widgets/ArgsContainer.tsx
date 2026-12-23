import { type AssignWidgetFragment } from "../rekuest";
import { notEmpty } from "../../vendor/core/util/utils";
import { PortsRootContext } from "../engine/PortsRootContext";
import { type ArgsContainerProps } from "../engine/tailwind";
import { type ArgPort, type PortOptions, type WidgetRegistryType } from "../engine/types";
import { portSize } from "../engine/portPresentation";
import { FollowValue } from "../engine/useFollowValue";
import { pathToName, portHash } from "../engine/utils";
import { cn } from "../../vendor/core/util/utils";
import React, { useMemo } from "react";
import { useController } from "react-hook-form";
import { PORT_GRID, PORT_STACK, portSpanClass } from "./gridColumns";

export { portHash };

type ResolvedPort = {
  port: ArgPort;
  Widget: ReturnType<WidgetRegistryType["getInputWidgetForPort"]>;
  path: string[];
};

/**
 * A port hidden through the `hidden` prop is a prefilled input, not an absent
 * one: it keeps its field registered so it is validated and submitted, it just
 * renders nothing.
 */
const HiddenPortField = ({ name }: { name: string }) => {
  useController({ name });
  return null;
};

const PortRow = React.memo(function PortRow({
  port,
  Widget,
  path,
  registry,
  options,
  bound,
}: ResolvedPort & {
  registry: WidgetRegistryType;
  options?: PortOptions;
  bound?: string;
}) {
  return (
    <div className={cn("relative", portSpanClass(portSize(port, port.widget)))}>
      <Widget
        port={port}
        bound={bound}
        widget={port.widget as unknown as AssignWidgetFragment}
        options={options}
        path={path}
      />
      <FollowValue followValue={port.widget?.followValue} path={path} />
    </div>
  );
});

/**
 * `PortOptions` applied to everything below, without every widget having to
 * know: `disable` through a fieldset (it disables every control inside),
 * `labels: false` and `minimal` by hiding the form slots.
 */
const optionsClass = (options?: PortOptions) =>
  cn(
    "contents",
    // Hints small and quiet, close under their control (see PORT_HINT).
    "[&_[data-slot=form-description]]:text-[11px] [&_[data-slot=form-description]]:leading-snug [&_[data-slot=form-description]]:text-muted-foreground/70",
    "[&_[data-slot=form-item]]:content-start [&_[data-slot=form-item]]:gap-1.5",
    options?.labels === false && "[&_[data-slot=form-label]]:hidden",
    options?.minimal && "[&_[data-slot=form-description]]:hidden",
  );

export const ArgsContainer = ({
  ports,
  options,
  registry,
  hidden,
  bound,
  path,
}: ArgsContainerProps) => {
  const hash = portHash(ports);
  const pathKey = path.join(".");

  // Resolve widgets and paths once per port set. Doing this in the render
  // body handed every widget a fresh `path` array on each render, which
  // defeated memoization down the widget tree and re-triggered search queries
  // keyed on it.
  const resolved = useMemo<ResolvedPort[]>(
    () =>
      ports.filter(notEmpty).map((port) => ({
        port,
        Widget: registry.getInputWidgetForPort(port),
        path: [...path, port.key],
      })),
    // `hash` and `pathKey` stand in for the identity of `ports` / `path`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hash, registry, pathKey],
  );

  return (
    <PortsRootContext.Provider value={path}>
      <fieldset disabled={options?.disable} className={optionsClass(options)}>
        <div className="@container">
          {resolved
            .filter((r) => hidden?.[r.port.key])
            .map((r) => (
              <HiddenPortField key={r.port.key} name={pathToName(r.path)} />
            ))}
          <div className={options?.layout === "stack" ? PORT_STACK : PORT_GRID}>
            {resolved
              .filter((r) => !hidden?.[r.port.key])
              .map((r) => (
                <PortRow key={r.port.key} {...r} registry={registry} options={options} bound={bound} />
              ))}
          </div>
        </div>
      </fieldset>
    </PortsRootContext.Provider>
  );
};
