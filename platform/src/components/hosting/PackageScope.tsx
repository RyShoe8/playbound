"use client";
import { createContext, useContext, useState, type ReactNode } from "react";

const Scope = createContext({ slots: 0, select: (_slots: number) => {} });
export const usePackage = () => useContext(Scope);
export function PackageScope({ children }: { children: ReactNode }) {
  const [slots, select] = useState(0);
  return <Scope.Provider value={{slots, select}}>{children}</Scope.Provider>;
}
