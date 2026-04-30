import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

import { setDemoIdentity, queryClient } from "@/lib/queryClient";
import type { Role } from "@shared/schema";

interface DemoUser {
  username: string;
  role: Role;
  displayName: string;
}

interface IdentityValue {
  user: DemoUser;
  users: DemoUser[];
  setUser: (username: string) => void;
  isLoading: boolean;
}

const IdentityContext = createContext<IdentityValue | null>(null);

const FALLBACK_USER: DemoUser = { username: "admin", role: "admin", displayName: "Operations Admin" };

export function IdentityProvider({ children }: { children: ReactNode }) {
  const { data: users, isLoading } = useQuery<DemoUser[]>({
    queryKey: ["/api/auth/users"],
  });
  const [username, setUsername] = useState<string>(FALLBACK_USER.username);

  useEffect(() => {
    setDemoIdentity(username);
    // Refetch every query whenever identity changes.
    queryClient.invalidateQueries();
  }, [username]);

  const user: DemoUser = useMemo(() => {
    return users?.find((u) => u.username === username) ?? FALLBACK_USER;
  }, [users, username]);

  const setUser = useCallback((u: string) => setUsername(u), []);

  return (
    <IdentityContext.Provider
      value={{ user, users: users ?? [], setUser, isLoading }}
    >
      {children}
    </IdentityContext.Provider>
  );
}

export function useIdentity(): IdentityValue {
  const ctx = useContext(IdentityContext);
  if (!ctx) throw new Error("useIdentity must be used within IdentityProvider");
  return ctx;
}
