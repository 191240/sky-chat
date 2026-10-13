'use client';

import { useEffect } from 'react';
import { initMonitor, destroyMonitor } from '@/lib/monitor-client';

export function MonitorProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    initMonitor();
    return () => destroyMonitor();
  }, []);

  return <>{children}</>;
}
