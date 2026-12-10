"use client";

import { forwardRef } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Icon-only button: always has an accessible name and a tooltip. */
export const IconButton = forwardRef(function IconButton(
  { label, children, variant = "outline", size = "icon", className, tooltipSide = "top", ...props },
  ref
) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button ref={ref} type="button" variant={variant} size={size} aria-label={label} className={cn("rounded-lg", className)} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side={tooltipSide}>
        {label}
      </TooltipContent>
    </Tooltip>
  );
});
