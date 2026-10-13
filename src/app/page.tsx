import Link from 'next/link';
import { ChatPanel } from '@/components/ChatPanel';
import { MonitorPanel } from '@/components/MonitorPanel';
import { ChatModeBadge } from '@/components/ChatModeBadge';

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-[var(--border)] px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold">Sky-Chat</h1>
          <span className="text-xs px-2 py-0.5 rounded bg-[var(--surface)] text-[var(--muted)] border border-[var(--border)]">
            + sky-monitor-sdk
          </span>
          <ChatModeBadge />
        </div>
        <Link
          href="/monitor"
          className="text-xs px-3 py-1.5 rounded-lg border border-[var(--border)] hover:border-[var(--accent)] transition-colors"
        >
          监控 Dashboard →
        </Link>
      </header>

      <main className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-4 p-4 max-w-6xl mx-auto w-full">
        <ChatPanel />
        <MonitorPanel />
      </main>
    </div>
  );
}
