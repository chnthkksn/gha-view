"use client";

import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useDashboardCache } from "@/hooks/use-dashboard-cache";
import { useSession } from "@/lib/auth-client";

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
}

const DashboardContext = createContext<DashboardContextType>({
  value: {},
  setValue: () => {},
});

/** What the dashboard is showing. Shared so search can change it. */
interface DashboardView {
  mobileView: MobileView;
  setMobileView: (view: MobileView) => void;
  selectedRepo: string | null;
  setSelectedRepo: (fullName: string | null) => void;
  runSearch: string;
  setRunSearch: (search: string) => void;
  /** Signed in and saved data restored, so GitHub data may be fetched */
  canFetch: boolean;
}

const DashboardViewContext = createContext<DashboardView | null>(null);

export function useDashboardView(): DashboardView {
  const view = useContext(DashboardViewContext);
  if (!view) throw new Error("useDashboardView needs a DashboardProvider");
  return view;
}

export function useDashboard() {
  const context = useContext(DashboardContext);
  return context.value;
}

export function useSetDashboard() {
  const context = useContext(DashboardContext);
  return context.setValue;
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
  const [selectedRepo, setSelectedRepo] = useState<string | null>(null);
  const [runSearch, setRunSearch] = useState("");
  const { data: session } = useSession();
  const canFetch = useDashboardCache(session?.user.id);

  const view = useMemo(
    () => ({
      mobileView,
      setMobileView,
      selectedRepo,
      setSelectedRepo,
      runSearch,
      setRunSearch,
      canFetch,
    }),
    [mobileView, selectedRepo, runSearch, canFetch]
  );

  return (
    <DashboardContext.Provider value={{ value, setValue }}>
      <DashboardViewContext.Provider value={view}>
        {children}
      </DashboardViewContext.Provider>
    </DashboardContext.Provider>
  );
}
