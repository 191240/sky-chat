import { Sidebar } from './components/Sidebar';
import { ChatPanel } from './components/ChatPanel';

export default function App() {
  return (
    <div className="h-screen w-full flex overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <Sidebar />
      <ChatPanel />
    </div>
  );
}
