import React, { useCallback, useEffect, useState } from 'react';

export function ErrorBox({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return <div className="error-box">{message}</div>;
}

export function OkBox({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return <div className="ok-box">{message}</div>;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return <div className="card"><span className="muted">{label}</span></div>;
}

export function Empty({ message }: { message: string }) {
  return <div className="card"><span className="muted">{message}</span></div>;
}

export function StatusDot({ tone }: { tone: 'ok' | 'warn' | 'bad' | 'muted' }) {
  return <span className={`dot dot-${tone}`} />;
}

export function healthTone(value: string | undefined | null): 'ok' | 'warn' | 'bad' | 'muted' {
  if (value === 'healthy' || value === 'connected' || value === 'available' || value === 'alive') return 'ok';
  if (value === 'degraded' || value === 'unknown' || value === 'checking') return 'warn';
  if (value === 'unavailable' || value === 'not_ready' || value === 'disconnected') return 'bad';
  return 'muted';
}

export function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(() => {
    setLoading(true);
    setError(null);
    loader()
      .then(setData)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(reload, [reload]);
  return { data, error, loading, reload };
}
