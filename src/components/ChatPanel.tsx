import React, { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { MessageSquare, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatNpr } from '../shared/nepalData';
import { EASE_OUT_IOS } from './GlassUI';

interface ChatPanelProps {
  initialConversationId?: number | null;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({ initialConversationId = null }) => {
  const { dbUser, apiFetch, lastWsEvent, wsConnected, refreshProfile } = useAuth();
  const [conversations, setConversations] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(initialConversationId);
  const [messages, setMessages] = useState<any[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [text, setText] = useState('');
  const [proposedPrice, setProposedPrice] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiFetch('/api/conversations');
      const list = res.conversations || [];
      setConversations(list);
      if (!selectedId && list.length > 0) {
        setSelectedId(initialConversationId || list[0].id);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingConvs(false);
    }
  }, [apiFetch, initialConversationId, selectedId]);

  const loadMessages = useCallback(
    async (convId: number) => {
      setLoadingMsgs(true);
      try {
        const res = await apiFetch(`/api/conversations/${convId}/messages`);
        setMessages(res.messages || []);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
        );
        await refreshProfile();
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoadingMsgs(false);
      }
    },
    [apiFetch, refreshProfile]
  );

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (initialConversationId) {
      setSelectedId(initialConversationId);
    }
  }, [initialConversationId]);

  useEffect(() => {
    if (selectedId) {
      loadMessages(selectedId);
    }
  }, [selectedId, loadMessages]);

  useEffect(() => {
    if (!lastWsEvent) return;
    if (lastWsEvent.event === 'chat:message') {
      const { conversationId, message } = lastWsEvent.payload || {};
      if (!message) return;
      if (conversationId === selectedId) {
        setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
        if (message.senderId !== dbUser?.id) {
          apiFetch(`/api/conversations/${conversationId}/read`, { method: 'PATCH' }).catch(() => {});
        }
      }
      loadConversations();
    } else if (lastWsEvent.event === 'chat:read') {
      const { conversationId } = lastWsEvent.payload || {};
      if (conversationId === selectedId) {
        setMessages((prev) => prev.map((m) => ({ ...m, isRead: true })));
      }
    }
  }, [lastWsEvent, selectedId, dbUser?.id, apiFetch, loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId || !text.trim()) return;
    setSending(true);
    setError('');
    try {
      const payload: any = { body: text.trim() };
      const parsedPrice = Number(proposedPrice);
      if (proposedPrice.trim() && Number.isFinite(parsedPrice) && parsedPrice > 0) {
        payload.proposedPriceNpr = parsedPrice;
      }
      const res = await apiFetch(`/api/conversations/${selectedId}/messages`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
      }
      setText('');
      setProposedPrice('');
      loadConversations();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const activeConv = conversations.find((c) => c.id === selectedId);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-900/10">
        <h1 className="font-display text-2xl font-bold text-slate-950">Messages</h1>
        <div className="glass-panel-subtle px-3 py-1.5 rounded-lg text-xs font-mono font-semibold text-slate-800">
          {wsConnected ? 'Connected' : 'Reconnecting'}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50/90 border border-red-300 text-xs font-semibold text-red-900">
          {error}
        </div>
      )}

      <div className="glass-panel rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-900/10 flex flex-col">
          <div className="p-4 border-b border-slate-900/10 text-xs font-bold text-slate-800">
            Conversations ({conversations.length})
          </div>
          {loadingConvs ? (
            <div className="p-6 text-xs text-slate-700">Loading...</div>
          ) : conversations.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              <div className="text-xs font-semibold text-slate-900">No conversations yet</div>
            </div>
          ) : (
            <div className="divide-y divide-slate-900/10 overflow-y-auto max-h-[500px]">
              {conversations.map((c) => {
                const isSelected = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-left p-4 transition-colors ${
                      isSelected
                        ? 'bg-slate-950 text-white'
                        : 'hover:bg-white/60 text-slate-950'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-sm truncate">
                        {c.otherParticipant?.fullName}
                      </div>
                      {c.unreadCount > 0 && (
                        <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-teal-600 text-white shrink-0">
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className={`text-xs mt-0.5 truncate font-medium ${isSelected ? 'text-teal-300' : 'text-teal-800'}`}>
                      {c.subject}
                    </div>
                    <div className={`text-xs mt-1 truncate ${isSelected ? 'text-slate-200' : 'text-slate-700'}`}>
                      {c.lastMessagePreview}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 flex flex-col justify-between">
          {!activeConv ? (
            <div className="flex-1 flex items-center justify-center p-10 text-sm text-slate-700 font-medium">
              Select a conversation.
            </div>
          ) : (
            <>
              <div className="glass-panel-subtle border-x-0 border-t-0 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-display font-bold text-slate-950 text-sm">
                    {activeConv.otherParticipant?.fullName} ·{' '}
                    <span className="capitalize font-medium text-slate-700">
                      {activeConv.otherParticipant?.role}
                    </span>
                  </div>
                  <div className="text-xs text-teal-800 font-semibold mt-0.5">
                    {activeConv.subject}
                    {activeConv.bookingStatus ? ` · ${activeConv.bookingStatus.replace('_', ' ')}` : ''}
                  </div>
                </div>
                {activeConv.bookingCode && (
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {activeConv.bookingCode}
                  </span>
                )}
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[390px] bg-white/30">
                {loadingMsgs && messages.length === 0 ? (
                  <div className="text-xs text-slate-700 text-center py-6">Loading...</div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderId === dbUser?.id;
                    return (
                      <motion.div
                        key={m.id}
                        initial={{ opacity: 0, y: 6, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ duration: 0.18, ease: EASE_OUT_IOS }}
                        className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${
                            isMine
                              ? 'glass-dark text-white'
                              : 'bg-white/90 backdrop-blur-md text-slate-950 border border-slate-900/10'
                          }`}
                        >
                          {m.proposedPriceNpr && (
                            <div
                              className={`text-xs font-mono font-bold mb-1 ${
                                isMine ? 'text-teal-300' : 'text-teal-800'
                              }`}
                            >
                              Offer: {formatNpr(m.proposedPriceNpr)}
                            </div>
                          )}
                          <p className="leading-relaxed whitespace-pre-wrap">{m.body}</p>
                          <div
                            className={`mt-1 text-[10px] font-mono flex items-center gap-2 ${
                              isMine ? 'text-slate-300 justify-end' : 'text-slate-600'
                            }`}
                          >
                            <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            {isMine && <span>{m.isRead ? '· Read' : '· Sent'}</span>}
                          </div>
                        </div>
                      </motion.div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={handleSend} className="glass-panel-subtle border-x-0 border-b-0 p-4">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Write a message..."
                    className="glass-input flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl text-sm"
                  />
                  <input
                    type="number"
                    min={100}
                    value={proposedPrice}
                    onChange={(e) => setProposedPrice(e.target.value)}
                    placeholder="Offer NPR"
                    className="glass-input w-28 px-3 py-2.5 rounded-xl text-xs font-mono"
                  />
                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.96 }}
                    disabled={sending || !text.trim()}
                    className="px-4 py-2.5 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </motion.button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
