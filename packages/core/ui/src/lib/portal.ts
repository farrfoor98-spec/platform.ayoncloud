'use client';
import { createContext, useContext } from 'react';

/**
 * Куда Menu выводит список. Внутри выдвижного меню AppShell — в него же: Dialog и Dropdown Menu тянут разные версии
 * react-focus-scope, и ловушка фокуса Dialog сразу закрывала бы меню, выведенное в body.
 */
export const PortalContainer = createContext<HTMLElement | null>(null);
export const usePortalContainer = () => useContext(PortalContainer) ?? undefined;
