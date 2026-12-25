'use client';
import { createContext, useContext, type AnchorHTMLAttributes, type ElementType, type ReactNode } from 'react';

const LinkContext = createContext<ElementType>('a');

/** Компонент ссылок приложения (next/link): переходы меняют только содержимое, каркас остаётся. Без него — обычный <a>. */
export function LinkProvider({ component, children }: { component: ElementType; children: ReactNode }) {
  return <LinkContext.Provider value={component}>{children}</LinkContext.Provider>;
}

export function KitLink(props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const Link = useContext(LinkContext);
  return <Link {...props} />;
}
