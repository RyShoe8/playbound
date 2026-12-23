"use client";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type HostingOption = "arena" | "forge" | "orbit";
type Package = { tier: string; slots: number; region?: string };

type Scope = {
  /** Set on the hosting page, where every Arena package can be bought in place. */
  inPlace: boolean;
  option: HostingOption;
  setOption: (option: HostingOption) => void;
  tier: string;
  slots: number;
  region: string;
  select: (slots: number) => void;
  choose: (pick: Partial<Package>) => void;
};

const Scope = createContext<Scope>({
  inPlace: false, option: "arena", setOption: () => {}, tier: "basic", slots: 0, region: "", select: () => {}, choose: () => {},
});
export const usePackage = () => useContext(Scope);

/** What someone is buying, shared by the planner, the packages and the game lists. */
export function PackageScope({ children, inPlace = false }: { children: ReactNode; inPlace?: boolean }) {
  const [option, setOption] = useState<HostingOption>("arena");
  const [pick, setPick] = useState({ tier: "basic", slots: 0, region: "" });
  const choose = useCallback((next: Partial<Package>) => setPick((now) => ({ ...now, ...next })), []);
  const select = useCallback((slots: number) => choose({ slots }), [choose]);
  const value = useMemo(() => ({ inPlace, option, setOption, ...pick, select, choose }), [inPlace, option, pick, select, choose]);
  return <Scope.Provider value={value}>{children}</Scope.Provider>;
}

/** Part of the hosting page that belongs to one tab. */
export function OptionSection({ option, children, className }: { option: HostingOption; children: ReactNode; className?: string }) {
  const open = usePackage().option === option;
  return <div data-host-section={option} data-host-option={option} hidden={!open} className={className}>{children}</div>;
}
