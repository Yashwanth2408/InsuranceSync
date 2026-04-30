import { Switch, Route, Router } from "wouter";
import { useHashLocation } from "wouter/use-hash-location";
import { QueryClientProvider } from "@tanstack/react-query";

import { queryClient } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { IdentityProvider } from "@/contexts/IdentityContext";
import { AppShell } from "@/components/AppShell";

import Dashboard from "@/pages/Dashboard";
import ClaimsList from "@/pages/ClaimsList";
import ClaimDetail from "@/pages/ClaimDetail";
import Intake from "@/pages/Intake";
import ReviewQueue from "@/pages/ReviewQueue";
import Audit from "@/pages/Audit";
import Settings from "@/pages/Settings";
import NotFound from "@/pages/not-found";

function AppRouter() {
  return (
    <Switch>
      <Route path="/" component={Dashboard} />
      <Route path="/claims" component={ClaimsList} />
      <Route path="/claims/:ref" component={ClaimDetail} />
      <Route path="/intake" component={Intake} />
      <Route path="/review" component={ReviewQueue} />
      <Route path="/audit" component={Audit} />
      <Route path="/settings" component={Settings} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={120}>
        <IdentityProvider>
          <Toaster />
          <Router hook={useHashLocation}>
            <AppShell>
              <AppRouter />
            </AppShell>
          </Router>
        </IdentityProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
