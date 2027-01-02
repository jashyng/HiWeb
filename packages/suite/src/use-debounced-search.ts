"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MAX_PENDING_EMITTED = 16;

/** `useDebouncedSearch` 配置项。 */
export interface UseDebouncedSearchOptions {
  readonly committedValue: string;
  readonly onCommit: (nextValue: string) => void;
  readonly delayMs?: number;
}

/** `useDebouncedSearch` 返回值。 */
export interface UseDebouncedSearchResult {
  readonly value: string;
  readonly onChange: (nextValue: string) => void;
  readonly flushNow: (overrideValue?: string) => void;
  readonly reset: (nextValue?: string) => void;
}

interface DraftState {
  readonly syncedCommitted: string;
  readonly draft: string;
  readonly pendingEmittedQueue: readonly string[];
  readonly externalSyncCount: number;
}

interface PendingTimer {
  readonly id: ReturnType<typeof setTimeout>;
  readonly syncGeneration: number;
}

function enqueuePendingEmitted(queue: readonly string[], value: string): readonly string[] {
  if (queue[queue.length - 1] === value) {
    return queue;
  }
  const next = [...queue, value];
  return next.length > MAX_PENDING_EMITTED ? next.slice(next.length - MAX_PENDING_EMITTED) : next;
}

/**
 * 受控防抖搜索输入 Hook：本地即时回显，静默指定时长后提交去空白值；
 * 外部 `committedValue` 变更时自动取消挂起定时器并同步，同时防止自身刚提交值的回弹覆盖，
 * 并支持 `flushNow` 立即提交与 `reset` 无回调重置。
 */
export function useDebouncedSearch({
  committedValue,
  onCommit,
  delayMs = 250,
}: UseDebouncedSearchOptions): UseDebouncedSearchResult {
  const [state, setState] = useState<DraftState>(() => ({
    syncedCommitted: committedValue,
    draft: committedValue,
    pendingEmittedQueue: [],
    externalSyncCount: 0,
  }));

  const pendingTimerRef = useRef<PendingTimer | null>(null);
  const valueRef = useRef(committedValue);
  const onCommitRef = useRef(onCommit);
  const lastExternalSyncRef = useRef(0);

  let effectiveState = state;
  if (state.syncedCommitted !== committedValue) {
    const matchedIndex = state.pendingEmittedQueue.indexOf(committedValue);
    if (matchedIndex !== -1) {
      effectiveState = {
        syncedCommitted: committedValue,
        draft: state.draft,
        pendingEmittedQueue: state.pendingEmittedQueue.slice(matchedIndex + 1),
        externalSyncCount: state.externalSyncCount,
      };
    } else {
      effectiveState = {
        syncedCommitted: committedValue,
        draft: committedValue,
        pendingEmittedQueue: [],
        externalSyncCount: state.externalSyncCount + 1,
      };
    }
    setState(effectiveState);
  }

  const externalSyncCount = effectiveState.externalSyncCount;
  const syncedCommitted = effectiveState.syncedCommitted;

  const clearPendingTimer = useCallback(() => {
    if (pendingTimerRef.current !== null) {
      clearTimeout(pendingTimerRef.current.id);
      pendingTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  useEffect(() => {
    valueRef.current = effectiveState.draft;
    if (effectiveState.externalSyncCount > lastExternalSyncRef.current) {
      lastExternalSyncRef.current = effectiveState.externalSyncCount;
      if (
        pendingTimerRef.current !== null &&
        pendingTimerRef.current.syncGeneration < effectiveState.externalSyncCount
      ) {
        clearPendingTimer();
      }
    }
  }, [clearPendingTimer, effectiveState.draft, effectiveState.externalSyncCount]);

  useEffect(() => {
    return () => {
      clearPendingTimer();
    };
  }, [clearPendingTimer]);

  const onChange = useCallback(
    (nextValue: string) => {
      lastExternalSyncRef.current = Math.max(lastExternalSyncRef.current, externalSyncCount);
      valueRef.current = nextValue;
      setState((prev) => ({
        ...prev,
        draft: nextValue,
      }));
      clearPendingTimer();
      const id = setTimeout(() => {
        if (pendingTimerRef.current?.id === id) {
          pendingTimerRef.current = null;
        }
        const normalized = nextValue.trim();
        setState((prev) => ({
          ...prev,
          pendingEmittedQueue:
            normalized !== prev.syncedCommitted
              ? enqueuePendingEmitted(prev.pendingEmittedQueue, normalized)
              : prev.pendingEmittedQueue,
        }));
        onCommitRef.current(normalized);
      }, delayMs);
      pendingTimerRef.current = { id, syncGeneration: externalSyncCount };
    },
    [clearPendingTimer, delayMs, externalSyncCount],
  );

  const flushNow = useCallback(
    (overrideValue?: string) => {
      const hasUnsyncedExternal = lastExternalSyncRef.current < externalSyncCount;
      if (hasUnsyncedExternal) {
        lastExternalSyncRef.current = externalSyncCount;
      }
      clearPendingTimer();
      const raw = overrideValue ?? (hasUnsyncedExternal ? syncedCommitted : valueRef.current);
      const normalized = raw.trim();
      valueRef.current = raw;
      setState((prev) => ({
        ...prev,
        draft: raw,
        pendingEmittedQueue:
          normalized !== prev.syncedCommitted
            ? enqueuePendingEmitted(prev.pendingEmittedQueue, normalized)
            : prev.pendingEmittedQueue,
      }));
      onCommitRef.current(normalized);
    },
    [clearPendingTimer, externalSyncCount, syncedCommitted],
  );

  const reset = useCallback(
    (nextValue = "") => {
      lastExternalSyncRef.current = Math.max(lastExternalSyncRef.current, externalSyncCount);
      clearPendingTimer();
      valueRef.current = nextValue;
      setState((prev) => ({
        ...prev,
        draft: nextValue,
        pendingEmittedQueue: [],
      }));
    },
    [clearPendingTimer, externalSyncCount],
  );

  return {
    value: effectiveState.draft,
    onChange,
    flushNow,
    reset,
  };
}
