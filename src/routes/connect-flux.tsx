import type { ReactNode } from "react";
import { SignInButton, useUser } from "@clerk/react";
import { Image } from "@unpic/react";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import type { FluxDeviceTokenSummary } from "@/server/fns/flux";
import { GoBack } from "@/components/go-back";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  ArrowRightLeft,
  Bookmark,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  ListOrdered,
  Play,
  ShieldCheck,
  Trash2,
} from "@/components/ui/hugeicons";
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
    meta: [
      { title: "Connect Flux | Pebbly" },
      {
        name: "description",
        content:
          "Link the Flux app to your Pebbly account and keep your watchlist, watch statuses, and collections in sync.",
      },
    ],
  }),
});

function formatDate(value: number | null) {
  return value ? new Date(value).toLocaleString() : "Never";
}

function deviceName() {
  if (typeof navigator === "undefined") return "Flux";
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "Flux on Android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "Flux on iPhone";
  if (/Macintosh/i.test(ua)) return "Flux on Mac";
  if (/Windows/i.test(ua)) return "Flux on Windows";
  return "Flux";
}

function appLink(token: string) {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const params = new URLSearchParams({ token, url: origin });
  return `flux://pebbly?${params.toString()}`;
}

const SYNC_SCOPE = [
  {
    icon: Bookmark,
    title: "Watchlist",
    detail: "Saved movies and shows are added or removed on both sides.",
  },
  {
    icon: Clock,
    title: "Watch status",
    detail: "Watching, done, dropped, and watch-again stay in step.",
  },
  {
    icon: ListOrdered,
    title: "Collections",
    detail: "Your custom lists, their titles, and their order sync too.",
  },
] as const;

function AppTile({
  label,
  children,
  dark = false,
}: {
  label: string;
  children: ReactNode;
  dark?: boolean;
}) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div
        className={
          dark
            ? "bg-primary text-primary-foreground flex size-14 items-center justify-center rounded-2xl shadow-sm"
            : "border-border bg-card flex size-14 items-center justify-center rounded-2xl border shadow-sm"
        }
      >
        {children}
      </div>
      <span className="text-label text-foreground">{label}</span>
    </div>
  );
}

function ConnectFluxPage() {
  const navigate = useNavigate();
  const { isLoaded, isSignedIn } = useUser();
  const [created, setCreated] = useState<{
    id: string;
    token: string;
  } | null>(null);
  const [tokens, setTokens] = useState<FluxDeviceTokenSummary[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setDevicesLoading(true);
    try {
      setTokens(await unwrap(listFluxDeviceTokens()));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load linked devices.",
      );
    } finally {
      setDevicesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSignedIn) void refresh();
    else if (isLoaded) {
      setCreated(null);
      setTokens([]);
    }
  }, [isLoaded, isSignedIn, refresh]);

  // Returning from the Flux app lands here again; refresh so the new token
  // switches from "Waiting" to "Active" without a manual reload.
  useEffect(() => {
    if (!isSignedIn) return;
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isSignedIn, refresh]);

  const generate = async () => {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const result = await unwrap(
        createFluxDeviceToken({ data: { name: deviceName() } }),
      );
      setCreated({ id: result.summary.id, token: result.token });
      setTokens((current) => [result.summary, ...current]);

      // Hand off to the Flux app on phones. Desktop browsers have no app to
      // open, so they keep the token fallback instead of a dead redirect.
      if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        window.setTimeout(() => {
          window.location.href = appLink(result.token);
        }, 250);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not link Flux.");
    } finally {
      setBusy(false);
    }
  };

  const copyToken = async (token: string) => {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Could not copy the token. Select it and copy it manually.");
    }
  };

  const revoke = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await unwrap(revokeFluxDeviceToken({ data: { id } }));
      setTokens((current) => current.filter((entry) => entry.id !== id));
      if (created?.id === id) setCreated(null);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not revoke access.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!isLoaded) {
    return (
      <main className="mx-auto flex min-h-[70vh] w-full max-w-2xl items-center justify-center px-4 py-8">
        <Spinner size="lg" />
      </main>
    );
  }

  const linked = Boolean(created) && isSignedIn;

  return (
    <main className="animate-fade-in-up mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-8">
        <GoBack title="Back" />
      </div>

      <header>
        <p className="text-label text-muted-foreground flex items-center gap-1.5">
          <span
            className="bg-success size-1.5 rounded-full"
            aria-hidden="true"
          />
          Two-way sync
        </p>
        <h1 className="text-h1 mt-3">Connect Flux</h1>
        <p className="text-muted-foreground mt-3 max-w-lg text-sm leading-relaxed">
          Link your Pebbly account to the Flux app. Your library keeps working
          in Pebbly, and Flux gets a copy it can read and update.
        </p>
      </header>

      <section className="border-border bg-card mt-8 overflow-hidden rounded-2xl border">
        <div className="border-border/60 from-secondary/40 to-card flex items-center justify-center gap-5 border-b bg-linear-to-b px-6 py-8 sm:gap-6">
          <AppTile label="Pebbly">
            <Image
              src="/logo.svg"
              alt=""
              width={30}
              height={30}
              className="size-7"
            />
          </AppTile>
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex items-center">
              <span
                className="bg-border/80 h-px w-5 sm:w-7"
                aria-hidden="true"
              />
              <span className="border-border bg-card text-muted-foreground flex size-8 items-center justify-center rounded-full border">
                <ArrowRightLeft className="size-4" aria-hidden="true" />
              </span>
              <span
                className="bg-border/80 h-px w-5 sm:w-7"
                aria-hidden="true"
              />
            </div>
            <span className="text-meta text-muted-foreground">Sync</span>
          </div>
          <AppTile label="Flux" dark>
            <Play className="size-6" aria-hidden="true" />
          </AppTile>
        </div>

        {linked && created ? (
          <div className="px-6 py-8 text-center sm:px-8">
            <div className="text-success-foreground bg-success/10 mx-auto flex size-12 items-center justify-center rounded-full">
              <CheckCircle2 className="size-6" aria-hidden="true" />
            </div>
            <h2 className="text-h2 mt-4">Flux is ready to link</h2>
            <p className="text-muted-foreground mx-auto mt-2 max-w-sm text-sm leading-relaxed">
              Open Flux to finish. If the app does not open, use the device
              token below.
            </p>
            <a
              href={appLink(created.token)}
              aria-label="Open Flux with this device token"
              className={buttonVariants({ size: "lg", className: "mt-5" })}
            >
              Open Flux
              <ExternalLink aria-hidden="true" className="size-4" />
            </a>
            <details className="border-border/60 bg-secondary/20 mt-6 rounded-lg border p-4 text-left">
              <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs font-medium transition-colors">
                Use a device token instead
              </summary>
              <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
                In Flux, open Settings → Pebbly sync, paste this token, and
                connect. It is shown only once.
              </p>
              <code className="bg-secondary mt-3 block rounded-md p-3 text-xs break-all">
                {created.token}
              </code>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-3"
                onClick={() => void copyToken(created.token)}
              >
                <Copy aria-hidden="true" className="size-3.5" />
                {copied ? "Copied" : "Copy token"}
              </Button>
            </details>
          </div>
        ) : (
          <>
            <div className="px-5 py-5 sm:px-6">
              <h2 className="text-h3">What Flux can access</h2>
              <ul className="mt-4 grid gap-3.5">
                {SYNC_SCOPE.map((item) => (
                  <li key={item.title} className="flex items-start gap-3">
                    <span className="border-border bg-secondary/60 text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md border">
                      <item.icon className="size-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-medium">{item.title}</p>
                      <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
                        {item.detail}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="border-border/60 bg-secondary/30 mt-5 flex gap-3 rounded-lg border p-3.5">
                <ShieldCheck
                  className="text-muted-foreground mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Only your library is shared. Your sign-in details and account
                  settings are never exposed to Flux, and you can revoke access
                  at any time.
                </p>
              </div>
            </div>

            <div className="border-border/60 flex flex-col gap-2 border-t p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-muted-foreground text-xs">
                You can disconnect Flux later from this page.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void navigate({ to: "/" })}
                >
                  Not now
                </Button>
                {isSignedIn ? (
                  <Button
                    type="button"
                    loading={busy}
                    disabled={busy}
                    onClick={() => void generate()}
                  >
                    Link Flux
                  </Button>
                ) : (
                  <SignInButton mode="modal">
                    <Button type="button">Sign in to link</Button>
                  </SignInButton>
                )}
              </div>
            </div>
          </>
        )}
      </section>

      {error && (
        <p
          className="border-destructive/30 bg-destructive/5 text-destructive mt-4 rounded-md border p-3 text-sm"
          role="alert"
        >
          {error}
        </p>
      )}

      {isSignedIn && (
        <section className="mt-10" aria-labelledby="devices-heading">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 id="devices-heading" className="text-h3">
                Linked devices
              </h2>
              <p className="text-muted-foreground mt-1 text-xs">
                Every device with access to your Pebbly library.
              </p>
            </div>
            {tokens.length > 0 && (
              <span className="text-meta text-muted-foreground">
                {tokens.length} linked
              </span>
            )}
          </div>

          <div className="mt-3 grid gap-2">
            {devicesLoading && tokens.length === 0 ? (
              <div className="border-border/70 flex items-center justify-center rounded-xl border border-dashed p-6">
                <Spinner />
              </div>
            ) : tokens.length === 0 ? (
              <div className="border-border/70 rounded-xl border border-dashed p-6 text-center">
                <p className="text-muted-foreground text-sm">
                  No devices linked yet. Flux will appear here after you
                  connect.
                </p>
              </div>
            ) : (
              tokens.map((entry) => (
                <div
                  key={entry.id}
                  className="border-border bg-card flex flex-wrap items-center gap-3 rounded-lg border p-3.5"
                >
                  <span className="bg-secondary text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md">
                    <Play className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium">
                        {entry.name ?? "Flux"}
                      </p>
                      {entry.lastUsedAt ? (
                        <Badge variant="success" size="sm">
                          Active
                        </Badge>
                      ) : (
                        <Badge variant="secondary" size="sm">
                          Waiting
                        </Badge>
                      )}
                    </div>
                    <p className="text-meta text-muted-foreground mt-0.5">
                      Created {formatDate(entry.createdAt)} · Last used{" "}
                      {entry.lastUsedAt
                        ? formatDate(entry.lastUsedAt)
                        : "Not yet"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => void revoke(entry.id)}
                    aria-label={`Revoke ${entry.name ?? "Flux"}`}
                  >
                    <Trash2 aria-hidden="true" className="size-3.5" />
                    Revoke
                  </Button>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </main>
  );
}
