import type { ReactNode } from "react";
import { SignInButton, useUser } from "@clerk/react";
import { Image } from "@unpic/react";
import { useCallback, useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import type {
  FluxDeviceTokenSummary,
  FluxLinkCodeInfo,
} from "@/server/fns/flux";
import { GoBack } from "@/components/go-back";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  ArrowRightLeft,
  Bookmark,
  CheckCircle2,
  Clock,
  ExternalLink,
  ListOrdered,
  Play,
  ShieldCheck,
  Trash2,
} from "@/components/ui/hugeicons";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  approveFluxDeviceCode,
  getFluxLinkCodeInfo,
  listFluxDeviceTokens,
  revokeFluxDeviceToken,
} from "@/server/fns/flux";
import { unwrap } from "@/server/schema/common";

type ConnectFluxSearch = {
  code?: string;
};

export const Route = createFileRoute("/connect-flux")({
  validateSearch: (search: Record<string, unknown>): ConnectFluxSearch => ({
    code:
      typeof search.code === "string" && search.code.trim()
        ? search.code.trim()
        : undefined,
  }),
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

function formatCodeInput(value: string) {
  const cleaned = value
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, 8);
  return cleaned.length > 4
    ? `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`
    : cleaned;
}

function returnToAppLink() {
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const params = new URLSearchParams({ linked: "1", url: origin });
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
    title: "Viewing history",
    detail:
      "Sync individual episodes, progress and viewing sessions. Manage alerts and restore watchlist backups.",
  },
  {
    icon: ListOrdered,
    title: "Collections",
    detail: "Edit or share lists, rank titles and manage saved picks.",
  },
  {
    icon: Bookmark,
    title: "Discover",
    detail:
      "Find recommendations and manage your taste profile and personalization.",
  },
] as const;

function formatDeviceLabel(value: string | null | undefined) {
  const cleaned = value?.trim().replace(/\bFlux Beta\b/gi, "Flux");
  return cleaned || "Flux";
}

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
    <div className="flex w-20 flex-col items-center gap-2 text-center">
      <div
        className={
          dark
            ? "bg-primary text-primary-foreground flex size-14 shrink-0 items-center justify-center rounded-2xl shadow-sm"
            : "border-border bg-card flex size-14 shrink-0 items-center justify-center rounded-2xl border shadow-sm"
        }
      >
        {children}
      </div>
      <span className="text-label text-foreground leading-none">{label}</span>
    </div>
  );
}

function ConnectFluxPage() {
  const navigate = useNavigate();
  const { code: queryCode } = Route.useSearch();
  const { isLoaded, isSignedIn } = useUser();
  const [enteredCode, setEnteredCode] = useState(() =>
    queryCode ? formatCodeInput(queryCode) : "",
  );
  const [codeInfo, setCodeInfo] = useState<FluxLinkCodeInfo | null>(null);
  const [approvedDevice, setApprovedDevice] = useState<string | null>(null);
  const [tokens, setTokens] = useState<FluxDeviceTokenSummary[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (queryCode) setEnteredCode(formatCodeInput(queryCode));
  }, [queryCode]);

  const refreshDevices = useCallback(async () => {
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
    if (!isSignedIn) {
      if (isLoaded) {
        setTokens([]);
        setCodeInfo(null);
        setApprovedDevice(null);
      }
      return;
    }
    void refreshDevices();
  }, [isLoaded, isSignedIn, refreshDevices]);

  useEffect(() => {
    if (!isSignedIn || !queryCode) {
      setCodeInfo(null);
      return;
    }
    let live = true;
    void unwrap(getFluxLinkCodeInfo({ data: { userCode: queryCode } }))
      .then((info) => {
        if (live) setCodeInfo(info);
      })
      .catch(() => {
        if (live) setCodeInfo(null);
      });
    return () => {
      live = false;
    };
  }, [isSignedIn, queryCode]);

  useEffect(() => {
    if (!isSignedIn) return;
    const onFocus = () => void refreshDevices();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isSignedIn, refreshDevices]);

  const approve = async (targetCode: string) => {
    setBusy(true);
    setError(null);
    try {
      const result = await unwrap(
        approveFluxDeviceCode({ data: { userCode: targetCode } }),
      );
      setApprovedDevice(formatDeviceLabel(result.summary.name));
      setTokens((current) => [result.summary, ...current]);
      if (queryCode && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        window.setTimeout(() => {
          window.location.href = returnToAppLink();
        }, 200);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not link Flux.");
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

  const activeQueryCode = queryCode ? formatCodeInput(queryCode) : null;
  const codeStatus = codeInfo?.status;
  const queryCodeUnavailable =
    Boolean(activeQueryCode) &&
    codeInfo != null &&
    codeStatus !== "pending" &&
    !approvedDevice;
  const cleanLength = enteredCode.replace(/[^A-Z0-9]/g, "").length;
  const isPhoneBrowser =
    typeof navigator !== "undefined" &&
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  return (
    <main className="animate-fade-in-up mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-8">
        <GoBack title="Back" />
      </div>

      <header>
        <h1 className="text-h1">Connect Flux</h1>
        <p className="text-muted-foreground mt-3 max-w-lg text-sm leading-relaxed">
          Only approve a device you trust. It can read and change your
          watchlist, episodes, collections, viewing history, release alerts and
          Discover preferences. It can also restore watchlist backups. Revoke
          access here at any time.
        </p>
      </header>

      <section className="border-border bg-card mt-8 overflow-hidden rounded-2xl border">
        <div className="border-border/60 from-secondary/40 to-card flex items-start justify-center gap-3 border-b bg-linear-to-b px-6 py-8 sm:gap-5">
          <AppTile label="Pebbly">
            <Image
              src="/logo.svg"
              alt=""
              width={28}
              height={28}
              className="block size-7"
            />
          </AppTile>
          <div className="flex flex-col items-center gap-2">
            <div className="flex h-14 items-center justify-center">
              <span
                className="bg-border/80 h-px w-5 sm:w-7"
                aria-hidden="true"
              />
              <span className="border-border bg-card text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full border">
                <ArrowRightLeft className="size-4" aria-hidden="true" />
              </span>
              <span
                className="bg-border/80 h-px w-5 sm:w-7"
                aria-hidden="true"
              />
            </div>
            <span className="text-meta text-muted-foreground leading-none">
              Sync
            </span>
          </div>
          <AppTile label="Flux" dark>
            <Play className="size-6 translate-x-0.5" aria-hidden="true" />
          </AppTile>
        </div>

        {approvedDevice && isSignedIn ? (
          <div className="px-6 py-8 text-center sm:px-8">
            <div className="text-success-foreground bg-success/10 mx-auto flex size-12 items-center justify-center rounded-full">
              <CheckCircle2 className="size-6" aria-hidden="true" />
            </div>
            <h2 className="text-h2 mt-4">{approvedDevice} is linked</h2>
            <p className="text-muted-foreground mx-auto mt-2 max-w-sm text-sm leading-relaxed">
              Your app finishes connecting automatically. You can return to Flux
              now.
            </p>
            {isPhoneBrowser && queryCode ? (
              <a
                href={returnToAppLink()}
                className={buttonVariants({ size: "lg", className: "mt-5" })}
              >
                Open Flux
                <ExternalLink aria-hidden="true" className="size-4" />
              </a>
            ) : null}
          </div>
        ) : (
          <>
            <div className="px-5 py-5 sm:px-6">
              {activeQueryCode ? (
                <div className="border-border/70 bg-secondary/35 mb-5 rounded-xl border p-4 text-center">
                  <p className="text-label text-muted-foreground">
                    {codeInfo?.deviceName
                      ? `Confirm code for ${formatDeviceLabel(codeInfo.deviceName)}`
                      : "Confirm linking code"}
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-bold tracking-[0.18em]">
                    {activeQueryCode}
                  </p>
                  {queryCodeUnavailable ? (
                    <p className="text-destructive mt-2 text-xs">
                      {codeStatus === "expired"
                        ? "This code has expired. Request a new code in Flux."
                        : codeStatus === "approved"
                          ? "This code has already been used."
                          : "This linking code is invalid."}
                    </p>
                  ) : null}
                </div>
              ) : isSignedIn ? (
                <div className="mb-5 space-y-2">
                  <label
                    htmlFor="flux-link-code"
                    className="text-sm font-medium"
                  >
                    Enter the 8-character code shown on Flux
                  </label>
                  <Input
                    id="flux-link-code"
                    value={enteredCode}
                    onChange={(event) =>
                      setEnteredCode(formatCodeInput(event.target.value))
                    }
                    placeholder="ABCD-1234"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    maxLength={9}
                    className="text-center font-mono text-lg tracking-[0.18em] uppercase"
                  />
                </div>
              ) : null}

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
                  Flux cannot see your sign-in details, delete your account or
                  approve other devices. You can revoke access at any time.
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
                    disabled={busy || queryCodeUnavailable || cleanLength !== 8}
                    onClick={() => void approve(activeQueryCode ?? enteredCode)}
                  >
                    Approve &amp; Link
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
                        {formatDeviceLabel(entry.name)}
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
                    aria-label={`Revoke ${formatDeviceLabel(entry.name)}`}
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
