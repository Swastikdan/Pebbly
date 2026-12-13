import { useCallback, useEffect, useRef, useState } from "react";

import type { Session } from "./session";
import type {
  DiscoveryFilters,
  DiscoveryItem,
  DiscoverySeed,
} from "@/domain/discovery";
import { discover } from "@/server/fns/discovery";
import { ApiError, unwrap } from "@/server/schema/common";
import {
  acceptResult,
  initialSession,
  nextBatch,
  reactToPick,
} from "./session";

export function useDiscovery(seeds: DiscoverySeed[], privateMode: boolean) {
  const [session, setSession] = useState(() => initialSession(seeds));
  const [previous, setPrevious] = useState<Session>();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [single, setSingle] = useState(false);
  const active = useRef<AbortController | null>(null);
  const retry = useRef<(() => void) | null>(null);
  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setBusy(false);
  }, []);
  const reset = useCallback(() => {
    cancel();
    setSession(initialSession());
    setPrevious(undefined);
    setText("");
    setError("");
    setSingle(false);
    retry.current = null;
  }, [cancel]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const touch = () => {
      clearTimeout(timer);
      timer = setTimeout(reset, 30 * 60_000);
    };
    touch();
    window.addEventListener("keydown", touch);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("pagehide", reset);
    return () => {
      active.current?.abort();
      clearTimeout(timer);
      window.removeEventListener("keydown", touch);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("pagehide", reset);
    };
  }, [reset]);
  const run = useCallback(
    async (next: Session, prompt = "", lookup = false) => {
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      setBusy(true);
      setError("");
      retry.current = null;
      try {
        const response = await unwrap(
          discover({
            data: {
              filters: next.filters,
              text: prompt || undefined,
              lookup,
              privateMode,
              checkCompleted: next.completed,
              excluded: [...next.hidden, ...next.batches.flat()],
              boost: next.boost,
              avoid: next.avoid,
            },
            signal: controller.signal,
          }),
        );
        if (controller.signal.aborted) return;
        setPrevious(session);
        setSession(acceptResult(next, response));
        setText(
          response.clarify && !response.choices && !response.checkCompleted
            ? prompt
            : "",
        );
        setSingle(!!response.pickOne);
      } catch (cause) {
        if (controller.signal.aborted) return;
        retry.current = () => void run(next, prompt, lookup);
        setError(
          cause instanceof ApiError
            ? cause.message
            : "Couldn't load picks. Check your connection and try again.",
        );
      } finally {
        if (!controller.signal.aborted) {
          active.current = null;
          setBusy(false);
        }
      }
    },
    [session, privateMode],
  );
  const launch = useRef(seeds.length > 0);
  useEffect(() => {
    if (!launch.current) return;
    // Schedule after mount so a Strict Mode replay or account switch cancels it.
    const timer = setTimeout(() => {
      launch.current = false;
      void run(session);
    }, 0);
    return () => clearTimeout(timer);
  }, [run, session]);
  const refine = (filters: DiscoveryFilters, prompt = "", completed = false) =>
    void run({ ...session, filters, batches: [], completed }, prompt);
  const another = () => void run(nextBatch(session));
  const submit = () => {
    const prompt = text.trim();
    if (session.result?.items.length) {
      if (
        /^(?:just )?(pick|choose) (?:just )?(one|1)(?: for me)?[.!?]*$/i.test(
          prompt,
        )
      ) {
        setSingle(true);
        setText("");
        return;
      }
      if (
        /^(?:something else|another (?:six|6|batch)|more|try again|surprise me)[.!?]*$/i.test(
          prompt,
        )
      ) {
        another();
        return;
      }
    }
    refine(session.filters, prompt);
  };
  function feedback(item: DiscoveryItem, action: "more" | "less" | "hide") {
    const updated = reactToPick(session, item, action);
    if (action === "hide") {
      cancel();
      setPrevious(session);
      setSession(updated);
      setSingle(false);
    } else void run({ ...updated, batches: [], completed: false });
  }
  function undo() {
    if (!previous) return;
    cancel();
    setSession(previous);
    setPrevious(undefined);
    setSingle(false);
    setError("");
    retry.current = null;
  }
  function edit(filters: DiscoveryFilters) {
    if (session.result) refine(filters);
    else {
      cancel();
      setSession({ ...session, filters });
    }
  }
  return {
    session,
    text,
    setText,
    busy,
    error,
    submit,
    lookup: () =>
      void run(
        { ...session, completed: false, batches: [] },
        text.trim(),
        true,
      ),
    edit,
    refine,
    feedback,
    another,
    reset,
    cancel,
    undo: previous ? undo : undefined,
    single,
    setSingle,
    retry: () => retry.current?.(),
  };
}
