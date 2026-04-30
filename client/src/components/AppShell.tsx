import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  ListChecks,
  ShieldCheck,
  Upload,
  ScrollText,
  Settings,
  Moon,
  Sun,
  ChevronsUpDown,
} from "lucide-react";

import { Logo } from "./Logo";
import { cn } from "@/lib/utils";
import { useIdentity } from "@/contexts/IdentityContext";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  testid: string;
  roles?: ("claimant" | "adjuster" | "admin")[];
  badgeKey?: "review";
}

const NAV: NavItem[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, testid: "nav-dashboard" },
  { href: "/claims", label: "Claims", icon: ListChecks, testid: "nav-claims" },
  { href: "/intake", label: "New Claim", icon: Upload, testid: "nav-intake" },
  {
    href: "/review",
    label: "Review Queue",
    icon: ShieldCheck,
    testid: "nav-review",
    roles: ["adjuster", "admin"],
    badgeKey: "review",
  },
  {
    href: "/audit",
    label: "Audit Log",
    icon: ScrollText,
    testid: "nav-audit",
    roles: ["adjuster", "admin"],
  },
  { href: "/settings", label: "Settings", icon: Settings, testid: "nav-settings" },
];

interface MetricsLite {
  totals?: { review?: number };
}

function useTheme() {
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") return "light";
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
  }, [theme]);
  return { theme, toggle: () => setTheme((t) => (t === "dark" ? "light" : "dark")) };
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, users, setUser } = useIdentity();
  const [location] = useLocation();
  const { theme, toggle } = useTheme();
  const { data: metrics } = useQuery<MetricsLite>({ queryKey: ["/api/metrics"] });
  const reviewCount = metrics?.totals?.review ?? 0;

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
        <div className="px-5 pt-5 pb-3">
          <Logo size={26} />
          <div className="mt-1 ml-9 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
            Claims Workflow Engine
          </div>
        </div>
        <nav className="px-3 py-2 flex flex-col gap-0.5">
          {NAV.filter((n) => !n.roles || n.roles.includes(user.role)).map((item) => {
            const Icon = item.icon;
            const isActive = location === item.href || (item.href !== "/" && location.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                data-testid={item.testid}
                className={cn(
                  "group relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  "hover-elevate",
                  isActive
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:text-sidebar-foreground",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="flex-1">{item.label}</span>
                {item.badgeKey === "review" && reviewCount > 0 ? (
                  <span
                    className="tabular px-1.5 py-px rounded text-[10px] font-semibold bg-foreground text-background"
                    data-testid="nav-review-badge"
                  >
                    {reviewCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto px-4 pb-4 pt-3 border-t border-sidebar-border">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                className="w-full flex items-center gap-3 rounded-md px-2 py-2 hover-elevate text-left"
                data-testid="role-switcher-trigger"
              >
                <div className="h-8 w-8 rounded-md bg-foreground text-background flex items-center justify-center text-xs font-semibold">
                  {user.displayName.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate" data-testid="text-current-user">
                    {user.displayName}
                  </div>
                  <div className="text-[11px] text-muted-foreground capitalize" data-testid="text-current-role">
                    {user.role}
                  </div>
                </div>
                <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64" data-testid="role-switcher-menu">
              <DropdownMenuLabel className="text-xs uppercase tracking-wider text-muted-foreground">
                Switch demo identity
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {users.map((u) => (
                <DropdownMenuItem
                  key={u.username}
                  onSelect={() => setUser(u.username)}
                  data-testid={`role-switch-${u.username}`}
                  className="flex items-center justify-between"
                >
                  <div>
                    <div className="text-sm">{u.displayName}</div>
                    <div className="text-[11px] text-muted-foreground capitalize">{u.role}</div>
                  </div>
                  {u.username === user.username && (
                    <span className="text-[10px] uppercase tracking-wider text-muted-foreground">Active</span>
                  )}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      <main className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 border-b border-border flex items-center px-4 lg:px-8 gap-3">
          <div className="lg:hidden">
            <Logo size={22} />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggle}
              data-testid="button-theme-toggle"
              aria-label="Toggle color theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
        </header>
        <div className="flex-1 px-4 lg:px-8 py-6 lg:py-10">{children}</div>
      </main>
    </div>
  );
}
