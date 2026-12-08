'use client';
/** Регионы с сервера (корневой layout) для карты на входе, регистрации и главной кабинета. null — API недоступен. */
import { createContext, useContext, type ReactNode } from 'react';
import type { MapRegion } from '@ayon/ui';

const RegionsContext = createContext<MapRegion[] | null>(null);

export function RegionsProvider({ regions, children }: { regions: MapRegion[] | null; children: ReactNode }) {
  return <RegionsContext.Provider value={regions}>{children}</RegionsContext.Provider>;
}

export const useMapRegions = () => useContext(RegionsContext);
