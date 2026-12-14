'use client';

import type { ComponentProps } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';

// shadcn/ui Popover adapted to the app's shared light and dark surfaces.
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverClose = PopoverPrimitive.Close;

export function PopoverContent({
    className = '', align = 'end', sideOffset = 8, ...props
}: ComponentProps<typeof PopoverPrimitive.Content>) {
    return (
        <PopoverPrimitive.Portal>
            <PopoverPrimitive.Content
                data-slot="popover-content"
                align={align}
                sideOffset={sideOffset}
                collisionPadding={12}
                className={`shell-popover tw:grid tw:gap-2 tw:max-w-[calc(100vw-24px)] ${className}`}
                {...props}
            />
        </PopoverPrimitive.Portal>
    );
}
