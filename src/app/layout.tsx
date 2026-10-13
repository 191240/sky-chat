import type { Metadata } from 'next';
import { MonitorProvider } from '@/components/MonitorProvider';
import './globals.css';

export const metadata: Metadata = {
  title: 'Sky-Chat',
  description: 'AI chat with Sky Monitor SDK integration',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>
        <MonitorProvider>{children}</MonitorProvider>
      </body>
    </html>
  );
}
