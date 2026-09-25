import { createContext, useContext, type MutableRefObject } from 'react';
import type { PendingTrick } from './lib/magic';

export type Route =
  | { kind: 'folders' }
  | { kind: 'list'; folderId: string }
  | { kind: 'note'; noteId: string; autoFocus?: boolean };

export interface Nav {
  push: (route: Route) => void;
  pop: () => void;
  /** Replace the top screen (e.g. compose a new note from inside a note). */
  replace: (route: Route) => void;
  /** Locked notes are viewable while this is true (like iOS, one unlock covers all). */
  unlocked: boolean;
  setUnlocked: (v: boolean) => void;
  /** Secret number trick waiting for the forced note to be opened (in memory only). */
  pendingTrick: MutableRefObject<PendingTrick | null>;
}

export const NavContext = createContext<Nav | null>(null);

export function useNav(): Nav {
  const ctx = useContext(NavContext);
  if (!ctx) throw new Error('useNav outside NavContext');
  return ctx;
}

export function isStandalone(): boolean {
  return (
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  );
}
