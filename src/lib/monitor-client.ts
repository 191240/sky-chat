'use client';

import {
  createMonitor,
  createErrorPlugin,
  createPerformancePlugin,
  createSsePlugin,
  createSessionPlugin,
  createTracePlugin,
  type Monitor,
} from '@demo/sky-monitor-sdk';

let monitorInstance: Monitor | null = null;

export function getMonitor(): Monitor {
  if (typeof window === 'undefined') {
    throw new Error('Monitor is only available in browser');
  }
  return monitorInstance!;
}

export function initMonitor(): Monitor {
  if (monitorInstance) return monitorInstance;

  monitorInstance = createMonitor({
    endpoint: '/api/monitor/report',
    appId: 'sky-chat',
    debug: process.env.NODE_ENV === 'development',
    flushInterval: 5000,
    context: {
      app: 'sky-chat',
      version: '0.1.0',
    },
  }).use(
    createErrorPlugin(),
    createPerformancePlugin(),
    createTracePlugin(),   // must init before SSE to chain fetch
    createSsePlugin(),
    createSessionPlugin(),
  );

  monitorInstance.init();
  return monitorInstance;
}

export function destroyMonitor(): void {
  monitorInstance?.destroy();
  monitorInstance = null;
}
