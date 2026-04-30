import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIdentity } from "@/contexts/IdentityContext";
import { useState } from "react";

interface MetaResponse {
  claimTypes: string[];
  roles: string[];
  fields: string[];
  confidenceThreshold: number;
  hasGroq: boolean;
}

interface HealthResponse {
  ok: boolean;
  service: string;
  version: string;
  extractor: string;
  confidenceThreshold: number;
  timestamp: string;
}

export default function SettingsPage() {
  const { user, users, setUser } = useIdentity();
  const queryClient = useQueryClient();
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const { data: meta } = useQuery<MetaResponse>({ queryKey: ["/api/meta"] });
  const { data: health } = useQuery<HealthResponse>({ queryKey: ["/api/health"] });

  const configureGroqMutation = useMutation({
    mutationFn: async (apiKey: string) => {
      const res = await fetch("/api/config/groq-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey }),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to configure Groq");
      }
      return res.json();
    },
    onSuccess: () => {
      setMessage({ type: "success", text: "✓ Groq API key configured successfully!" });
      setApiKeyInput("");
      // Refetch health and meta to update the UI
      queryClient.invalidateQueries({ queryKey: ["/api/meta"] });
      queryClient.invalidateQueries({ queryKey: ["/api/health"] });
      setTimeout(() => setMessage(null), 3000);
    },
    onError: (err) => {
      setMessage({ type: "error", text: `✗ ${err instanceof Error ? err.message : "Configuration failed"}` });
      setTimeout(() => setMessage(null), 5000);
    },
  });

  const handleConfigureGroq = () => {
    if (!apiKeyInput.trim()) {
      setMessage({ type: "error", text: "Please enter an API key" });
      return;
    }
    configureGroqMutation.mutate(apiKeyInput);
  };

  return (
    <div className="space-y-6 max-w-3xl" data-testid="page-settings">
      <div>
        <div className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Configuration</div>
        <h1 className="font-display text-2xl font-semibold mt-1 tracking-tight">Settings</h1>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Demo Identity
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            This sandbox uses an in-memory role switcher in place of JWT authentication.
            All API calls send <code className="text-xs font-mono px-1 py-0.5 bg-muted rounded">X-Demo-User</code> with
            the active username.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {users.map((u) => (
              <button
                key={u.username}
                onClick={() => setUser(u.username)}
                className={`text-left border rounded-md px-3 py-2.5 hover-elevate transition-colors ${
                  u.username === user.username ? "border-foreground bg-accent" : "border-border"
                }`}
                data-testid={`settings-user-${u.username}`}
              >
                <div className="text-sm font-medium">{u.displayName}</div>
                <div className="text-[11px] text-muted-foreground capitalize">
                  {u.role} · {u.username}
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Extractor configuration
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-3 gap-y-3 text-sm">
            <dt className="text-muted-foreground">Active engine</dt>
            <dd className="col-span-2 font-mono text-xs" data-testid="text-engine">
              {health?.extractor ?? "—"}
            </dd>
            <dt className="text-muted-foreground">Confidence threshold</dt>
            <dd className="col-span-2 tabular" data-testid="text-threshold">
              {meta ? `${(meta.confidenceThreshold * 100).toFixed(0)}%` : "—"}
            </dd>
            <dt className="text-muted-foreground">Groq key detected</dt>
            <dd className="col-span-2" data-testid="text-groq-status">
              {meta?.hasGroq ? "Yes — Groq adapter active" : "No — heuristic engine in use"}
            </dd>
            <dt className="text-muted-foreground">Health</dt>
            <dd className="col-span-2 font-mono text-xs">
              {health?.ok ? "ok" : "down"} · {health?.version}
            </dd>
            <dt className="text-muted-foreground">Schema fields</dt>
            <dd className="col-span-2 font-mono text-xs">{meta?.fields.join(", ")}</dd>
            <dt className="text-muted-foreground">Claim types</dt>
            <dd className="col-span-2 font-mono text-xs">{meta?.claimTypes.join(", ")}</dd>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Configure Groq LLM Extraction
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Enhance claim extraction with Groq's Mixtral LLM. The AI adapter handles ambiguous documents and works seamlessly with the heuristic fallback.
          </p>

          {message && (
            <div
              className={`text-sm px-3 py-2 rounded ${
                message.type === "success"
                  ? "bg-green-500/10 text-green-600 border border-green-500/20"
                  : "bg-red-500/10 text-red-600 border border-red-500/20"
              }`}
            >
              {message.text}
            </div>
          )}

          {meta?.hasGroq ? (
            <div className="bg-green-500/5 border border-green-500/20 rounded px-3 py-3">
              <div className="text-sm font-medium text-green-600">✓ Groq LLM is Active</div>
              <div className="text-xs text-green-600/80 mt-1">Your system is now using Groq for intelligent claim extraction.</div>
            </div>
          ) : (
            <div className="space-y-3 border border-border rounded px-3 py-3">
              <div className="space-y-2">
                <label className="text-xs font-medium text-muted-foreground">Groq API Key</label>
                <Input
                  type="password"
                  placeholder="gsk_..."
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  disabled={configureGroqMutation.isPending}
                  className="font-mono text-xs"
                />
              </div>
              <div className="text-xs text-muted-foreground">
                Get your free Groq API key from{" "}
                <a href="https://console.groq.com" target="_blank" rel="noopener noreferrer" className="text-blue-500 hover:underline">
                  console.groq.com
                </a>
              </div>
              <Button
                onClick={handleConfigureGroq}
                disabled={configureGroqMutation.isPending || !apiKeyInput.trim()}
                size="sm"
                className="w-full"
              >
                {configureGroqMutation.isPending ? "Validating..." : "Enable Groq LLM"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
