import { useUser } from "@clerk/react";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";

import type { FluxDeviceTokenSummary } from "@/server/fns/flux";
import { GoBack } from "@/components/go-back";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  createFluxDeviceToken,
  listFluxDeviceTokens,
  revokeFluxDeviceToken,
} from "@/server/fns/flux";
import { unwrap } from "@/server/schema/common";

export const Route = createFileRoute("/connect-flux")({
  component: ConnectFluxPage,
  head: () => ({
    meta: [{ title: "Connect Flux | Pebbly" }],
  }),
});

function formatDate(value: number | null) {
  return value ? new Date(value).toLocaleString() : "Never";
}

function ConnectFluxPage() {
  const { isLoaded, isSignedIn } = useUser();
  const [token, setToken] = useState<string | null>(null);
  const [tokens, setTokens] = useState<FluxDeviceTokenSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setTokens(await unwrap(listFluxDeviceTokens()));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load device tokens.",
      );
    }
  }, []);

  useEffect(() => {
    if (isSignedIn) void refresh();
  }, [isSignedIn, refresh]);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await unwrap(
        createFluxDeviceToken({ data: { name: "Flux Beta" } }),
      );
      setToken(result.token);
      setTokens((current) => [result.summary, ...current]);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not create a token.",
      );
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await unwrap(revokeFluxDeviceToken({ data: { id } }));
      setTokens((current) => current.filter((entry) => entry.id !== id));
      setToken(null);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not revoke the token.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!isLoaded) return null;
  if (!isSignedIn) {
    return (
      <main className="mx-auto min-h-screen max-w-3xl px-4 py-8">
        <GoBack title="Back" />
        <h1 className="text-h1 mt-6">Connect Flux</h1>
        <p className="text-muted-foreground mt-2">
          Sign in to create a device token for Flux.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl space-y-8 px-4 py-8">
      <GoBack title="Back" />
      <header>
        <h1 className="text-h1">Connect Flux</h1>
        <p className="text-muted-foreground mt-2">
          Create a device token for the Flux app. Flux uses it to read and write
          your Pebbly watchlist statuses.
        </p>
      </header>

      <section className="border-border rounded-lg border p-5">
        <h2 className="text-lg font-semibold">New device token</h2>
        <p className="text-muted-foreground mt-1 text-sm">
          Copy the token into Settings → Pebbly watchlist in Flux. It is shown
          once; revoke it here if you stop using that device.
        </p>
        <Button
          type="button"
          className="mt-4"
          disabled={busy}
          onClick={() => void generate()}
        >
          {busy ? <Spinner aria-hidden="true" /> : null}
          Generate token
        </Button>
        {token ? (
          <div className="mt-4 space-y-2">
            <code className="bg-secondary block rounded-md p-3 text-xs break-all">
              {token}
            </code>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void navigator.clipboard.writeText(token)}
            >
              Copy token
            </Button>
          </div>
        ) : null}
        {error ? (
          <p className="text-destructive mt-3 text-sm">{error}</p>
        ) : null}
      </section>

      <section className="border-border rounded-lg border p-5">
        <h2 className="text-lg font-semibold">Active tokens</h2>
        {tokens.length ? (
          <div className="mt-4 space-y-3">
            {tokens.map((entry) => (
              <div
                key={entry.id}
                className="border-border flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {entry.name ?? "Flux"}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Created {formatDate(entry.createdAt)} · Last used{" "}
                    {formatDate(entry.lastUsedAt)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void revoke(entry.id)}
                >
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-muted-foreground mt-2 text-sm">
            No device tokens yet.
          </p>
        )}
      </section>
    </main>
  );
}
