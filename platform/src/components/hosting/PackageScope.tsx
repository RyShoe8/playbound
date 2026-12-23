"use client";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

const Scope = createContext<{ slots: number; select: (slots: number) => void }>({ slots: 0, select: () => {} });
export const usePackage = () => useContext(Scope);

/** The size someone picked, shared by the slot picker and the game lists. */
export function PackageScope({ children }: { children: ReactNode }) {
  const [slots, select] = useState(0);
  const value = useMemo(() => ({ slots, select }), [slots]);
  return <Scope.Provider value={value}>{children}</Scope.Provider>;
}
