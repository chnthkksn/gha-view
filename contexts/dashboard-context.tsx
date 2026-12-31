"use client";

import { createContext, useContext, ReactNode, useState } from "react";

/** Which list phones show; wider screens show both. */
export type MobileView = "runs" | "repos";

interface DashboardContextValue {
  onRefresh?: () => void;
  isRefreshing?: boolean;
  isAutoRefreshEnabled?: boolean;
  onAutoRefreshToggle?: (enabled: boolean) => void;
  lastUpdated?: number;
}

interface DashboardContextType {
  value: DashboardContextValue;
  setValue: (value: DashboardContextValue) => void;
  mobileView: MobileView;
  setMobileView: (view: MobileView) => void;
}

const DashboardContext = createContext<DashboardContextType>({
  value: {},
  setValue: () => {},
  mobileView: "runs",
  setMobileView: () => {},
});

export function useDashboard() {
  const context = useContext(DashboardContext);
  return context.value;
}

export function useSetDashboard() {
  const context = useContext(DashboardContext);
  return context.setValue;
}

export function useMobileView() {
  const { mobileView, setMobileView } = useContext(DashboardContext);
  return [mobileView, setMobileView] as const;
}

interface DashboardProviderProps {
  children: ReactNode;
  value?: DashboardContextValue;
}

export function DashboardProvider({
  children,
  value: initialValue = {},
}: DashboardProviderProps) {
  const [value, setValue] = useState<DashboardContextValue>(initialValue);
  const [mobileView, setMobileView] = useState<MobileView>("runs");

  return (
    <DashboardContext.Provider 
      value={{ value, setValue, mobileView, setMobileView }}
    >
      {children}
    </DashboardContext.Provider>
  );
}
