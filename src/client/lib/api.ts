import type {
  ErrorResponse,
  RescueResponse,
  RescueTargetResponse,
  ShareResponse,
  StateResponse,
  SubmitResponse,
} from '../../shared/api';
import type { Path } from '../../shared/engine';

const call = async <T>(url: string, init?: RequestInit): Promise<T> => {
  const res = await fetch(url, init);
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // fall through
  }
  if (!res.ok) {
    const msg = (data as ErrorResponse | null)?.message ?? `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
};

export const fetchState = () => call<StateResponse>('/api/state');

export const submitPath = (path: Path) =>
  call<SubmitResponse>('/api/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path }),
  });

export const shareResult = () =>
  call<ShareResponse>('/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });

export const fetchRescueTarget = (skip: string[]) =>
  call<RescueTargetResponse>(`/api/rescue?skip=${encodeURIComponent(skip.join(','))}`);

export const sendRescue = (target: string, path: Path) =>
  call<RescueResponse>('/api/rescue', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ target, path }),
  });
