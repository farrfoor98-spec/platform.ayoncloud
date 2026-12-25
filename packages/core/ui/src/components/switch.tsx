'use client';
import * as RSwitch from '@radix-ui/react-switch';
import { useId, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export function Switch({ label, className, ...p }: RSwitch.SwitchProps & { label: ReactNode }) {
  const id = useId();
  return (
    <div className={cn('flex min-h-10 items-center justify-between gap-4', className)}>
      <label htmlFor={id} className="text-base text-body">{label}</label>
      <RSwitch.Root id={id} className="relative h-6 w-10 shrink-0 rounded-full bg-field before:absolute before:-inset-2 before:content-[''] transition-colors data-[state=checked]:bg-brand-fill" {...p}>
        <RSwitch.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow-raised transition-transform data-[state=checked]:translate-x-[18px]" />
      </RSwitch.Root>
    </div>
  );
}
