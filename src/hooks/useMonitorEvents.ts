'use client';

import { useCallback, useEffect, useState } from 'react';
import { getMonitor } from '@/lib/monitor-client';

interface MonitorEventView {
  id: string;
  type: string;
  timestamp: number;
  summary: string;
  sessionId: string;
  traceId: string | null;
}

export function useMonitorEvents(refreshKey = 0) {
  const [events, setEvents] = useState<MonitorEventView[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/monitor/events?limit=30');
      const data = await res.json();
      setEvents(data.events ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 8000);
    return () => clearInterval(timer);
  }, [refresh, refreshKey]);

  const triggerError = () => {
    throw new Error('Sky-Chat demo: intentional error');
  };

  const triggerTrack = () => {
    getMonitor().track('demo_button', { source: 'monitor_panel' });
    setTimeout(refresh, 2000);
  };

  return { events, loading, refresh, triggerError, triggerTrack };
}
