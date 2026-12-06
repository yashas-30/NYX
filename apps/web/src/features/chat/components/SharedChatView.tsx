import React, { useEffect, useState } from 'react';
import { ArrowLeft, MessageSquare, AlertCircle } from 'lucide-react';
import { Button } from '@src/shared/components/ui/button';

interface SharedMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: number;
}

interface SharedConversationData {
  id: string;
  title?: string;
  created_at?: number;
  updated_at?: number;
  messages?: SharedMessage[];
}

export const SharedChatView: React.FC = () => {
  const [data, setData] = useState<SharedConversationData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const shareId = window.location.pathname.split('/').pop();
    if (!shareId) {
      setError('Invalid share link: Missing conversation identifier.');
      return;
    }

    import('@tauri-apps/api/core')
      .then(({ invoke }) => {
        invoke<SharedConversationData | null>('db_get_shared_conversation', { shareId })
          .then((d) => {
            if (!d) throw new Error('Shared conversation not found or expired.');
            setData(d);
          })
          .catch((e: any) => setError(e?.message || String(e)));
      })
      .catch((err) => {
        setError(`Failed to connect to local database: ${err.message || String(err)}`);
      });
  }, []);

  if (error) {
    return (
      <div className="flex items-center justify-center h-screen bg-[#000000] text-foreground flex-col gap-4 p-6 select-none">
        <div className="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/20 flex items-center justify-center text-red-400">
          <AlertCircle size={24} />
        </div>
        <h1 className="text-xl font-bold text-white tracking-tight">Conversation Unavailable</h1>
        <p className="text-sm text-zinc-400 max-w-md text-center">{error}</p>
        <a
          href="/"
          className="inline-flex items-center gap-2 px-4 py-2 mt-2 rounded-lg bg-zinc-900 border border-white/10 text-xs font-mono text-zinc-300 hover:text-white hover:bg-zinc-800 transition-colors"
        >
          <ArrowLeft size={14} />
          Return to App
        </a>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center h-screen bg-[#000000] flex-col gap-3 select-none">
        <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin will-change-transform" />
        <span className="text-xs font-mono text-zinc-500">Loading shared conversation...</span>
      </div>
    );
  }

  const dateStr = data.updated_at
    ? new Date(data.updated_at * 1000).toLocaleString()
    : 'Recently';

  return (
    <div className="h-screen flex flex-col bg-[#000000] text-foreground w-full max-w-4xl mx-auto border-x border-white/10 font-sans">
      {/* Top Header */}
      <header className="p-4 border-b border-white/10 flex justify-between items-center bg-[#09090b]/80 backdrop-blur-md sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center text-zinc-400 shrink-0">
            <MessageSquare size={16} />
          </div>
          <div className="min-w-0">
            <h1 className="font-semibold text-sm text-white truncate max-w-md sm:max-w-lg">
              {data.title || 'Shared Conversation'}
            </h1>
            <p className="text-[11px] font-mono text-zinc-500">
              Shared on {dateStr}
            </p>
          </div>
        </div>
        <a
          href="/"
          className="px-3.5 py-1.5 bg-primary text-primary-foreground text-xs rounded-lg font-semibold hover:bg-primary/90 transition-colors shadow-sm"
        >
          Open in NYX
        </a>
      </header>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
        {data.messages && data.messages.length > 0 ? (
          data.messages.map((msg, idx) => (
            <div
              key={idx}
              className={`p-4 rounded-xl border text-sm transition-all ${
                msg.role === 'user'
                  ? 'bg-zinc-900/60 border-white/10 ml-8 sm:ml-16 text-zinc-200'
                  : 'bg-[#09090b] border-white/5 mr-8 sm:mr-16 text-zinc-300'
              }`}
            >
              <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-1.5 flex items-center justify-between">
                <span>{msg.role === 'user' ? 'You' : 'Assistant'}</span>
                {msg.timestamp && (
                  <span className="opacity-60">{new Date(msg.timestamp).toLocaleTimeString()}</span>
                )}
              </div>
              <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
            </div>
          ))
        ) : (
          <div className="text-center py-12 text-xs font-mono text-zinc-500">
            This conversation contains no messages.
          </div>
        )}
      </div>
    </div>
  );
};
