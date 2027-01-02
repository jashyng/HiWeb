"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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
  readonly pendingEmitted: string | null;
  readonly externalSyncCount: number;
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
    pendingEmitted: null,
    externalSyncCount: 0,
  }));

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const valueRef = useRef(committedValue);
  const onCommitRef = useRef(onCommit);
  const lastExternalSyncRef = useRef(0);

  let effectiveState = state;
  if (state.syncedCommitted !== committedValue) {
    if (state.pendingEmitted === committedValue) {
      effectiveState = {
        syncedCommitted: committedValue,
        draft: state.draft,
        pendingEmitted: null,
        externalSyncCount: state.externalSyncCount,
      };
    } else {
      effectiveState = {
        syncedCommitted: committedValue,
        draft: committedValue,
        pendingEmitted: null,
        externalSyncCount: state.externalSyncCount + 1,
      };
    }
    setState(effectiveState);
  }

  const clearPendingTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  useEffect(() => {
    valueRef.current = effectiveState.draft;
    if (effectiveState.externalSyncCount !== lastExternalSyncRef.current) {
      lastExternalSyncRef.current = effectiveState.externalSyncCount;
      clearPendingTimer();
    }
  }, [clearPendingTimer, effectiveState.draft, effectiveState.externalSyncCount]);

  useEffect(() => {
    return () => {
      clearPendingTimer();
    };
  }, [clearPendingTimer]);

  const onChange = useCallback(
    (nextValue: string) => {
      valueRef.current = nextValue;
      setState((prev) => ({
        ...prev,
        draft: nextValue,
      }));
      clearPendingTimer();
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        const normalized = nextValue.trim();
        setState((prev) => ({
          ...prev,
          pendingEmitted: normalized,
        }));
        onCommitRef.current(normalized);
      }, delayMs);
    },
    [clearPendingTimer, delayMs],
  );

  const flushNow = useCallback(
    (overrideValue?: string) => {
      clearPendingTimer();
      const raw = overrideValue ?? valueRef.current;
      const normalized = raw.trim();
      valueRef.current = raw;
      setState((prev) => ({
        ...prev,
        draft: raw,
        pendingEmitted: normalized,
      }));
      onCommitRef.current(normalized);
    },
    [clearPendingTimer],
  );

  const reset = useCallback(
    (nextValue = "") => {
      clearPendingTimer();
      valueRef.current = nextValue;
      setState((prev) => ({
        ...prev,
        draft: nextValue,
        pendingEmitted: nextValue.trim(),
      }));
    },
    [clearPendingTimer],
  );

  return {
    value: effectiveState.draft,
    onChange,
    flushNow,
    reset,
  };
}
