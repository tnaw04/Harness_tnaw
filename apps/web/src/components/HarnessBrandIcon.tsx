import type { ComponentPropsWithoutRef } from "react";

import harnessMascotUrl from "../assets/harness-mascot-64.png";
import { cn } from "../lib/utils";

export function HarnessBrandIcon({
  alt = "",
  className,
  ...props
}: Omit<ComponentPropsWithoutRef<"img">, "src" | "alt"> & {
  readonly alt?: string;
}) {
  return (
    <img
      {...props}
      data-slot="harness-brand-icon"
      src={harnessMascotUrl}
      alt={alt}
      draggable={false}
      className={cn(
        "pointer-events-none select-none object-contain [image-rendering:pixelated]",
        className,
      )}
    />
  );
}
