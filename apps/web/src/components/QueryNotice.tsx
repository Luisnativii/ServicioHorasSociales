import type { ReactNode } from 'react';

export default function QueryNotice({ state, children, action, onAction }: {
  state: 'loading' | 'error' | 'empty';
  children: ReactNode;
  action?: string;
  onAction?: () => void;
}) {
  return <div className="query-notice" data-state={state}>
    <p role={state === 'error' ? 'alert' : 'status'}>{children}</p>
    {action && onAction && <button type="button" className="shell-secondary" onClick={onAction}>{action}</button>}
  </div>;
}
