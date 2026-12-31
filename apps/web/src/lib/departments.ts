'use client';

import { useEffect, useState } from 'react';
import { fetchEnabledVerticals } from '@/lib/api-client';

/** Menu icon per root category. Which departments are shown comes from the API (FR-BIZ-001). */
export const DEPARTMENT_ICONS: Record<string, string> = {
  clothing: 'Shirt',
  electronics: 'Cpu',
  cosmetics: 'Sparkles',
  'home-decor': 'Lamp',
  books: 'BookOpen',
};

export interface DepartmentLink {
  name: string;
  slug: string;
  icon: string;
  /** The vertical's landing page (it falls back to the listing when none is published). */
  href: string;
}

/**
 * Departments of the enabled business verticals, for menus. Empty until loaded and when the API
 * cannot be reached, so a switched-off vertical is never linked.
 */
export function useDepartments(): DepartmentLink[] {
  const [links, setLinks] = useState<DepartmentLink[]>([]);
  useEffect(() => {
    let active = true;
    fetchEnabledVerticals().then((vs) => {
      if (!active) return;
      setLinks(
        vs.map((v) => ({ name: v.categoryName, slug: v.categorySlug, icon: DEPARTMENT_ICONS[v.categorySlug] ?? 'Cpu', href: `/${v.key}` })),
      );
    });
    return () => {
      active = false;
    };
  }, []);
  return links;
}
