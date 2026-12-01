'use client';

import type * as React from 'react';

import { Select } from '@/components/ui/select';
import { useHydrated } from '@/lib/use-hydrated';

/** The time zone the browser is in, which is a good first guess for where someone spends. */
export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

function allTimeZones(chosen: string): string[] {
  const zones = Intl.supportedValuesOf('timeZone');
  // The list leaves out `UTC` and any zone the browser knows by another name, though both are valid.
  return chosen !== '' && !zones.includes(chosen) ? [chosen, ...zones] : zones;
}

/**
 * Every IANA time zone the browser knows. The list is the browser's own and differs from the server's, so
 * until the page is in the browser only the chosen zone is listed.
 */
export function TimeZoneSelect({
  value,
  ...props
}: Omit<React.ComponentProps<'select'>, 'children' | 'value'> & { value: string }) {
  const hydrated = useHydrated();
  const zones = hydrated ? allTimeZones(value) : value === '' ? [] : [value];
  return (
    <Select value={value} {...props}>
      {value === '' && <option value="" disabled />}
      {zones.map((zone) => (
        <option key={zone} value={zone}>
          {zone.replaceAll('_', ' ')}
        </option>
      ))}
    </Select>
  );
}
