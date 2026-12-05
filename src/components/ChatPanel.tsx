import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatNpr } from '../shared/nepalData';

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

  // Real-time WebSocket message & read updates (idempotent)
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
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Messages &amp; Booking Chat</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Direct encrypted session messaging between cargo owners and transport operators.
          </p>
        </div>
        <div className="text-xs font-mono text-slate-600">
          Real-time channel: {wsConnected ? 'Connected' : 'Reconnecting'}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[540px]">
        {/* Left: Conversation List */}
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
          <div className="p-4 border-b border-slate-100 text-xs font-semibold text-slate-700">
            Conversations ({conversations.length})
          </div>
          {loadingConvs ? (
            <div className="p-6 text-xs text-slate-500">Loading conversations...</div>
          ) : conversations.length === 0 ? (
            <div className="p-8 text-center">
              <MessageSquare className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <div className="text-xs font-semibold text-slate-700">No conversations yet</div>
              <p className="text-xs text-slate-500 mt-1">
                Start a chat from any vehicle listing, cargo request, or active booking.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 overflow-y-auto max-h-[500px]">
              {conversations.map((c) => {
                const isSelected = c.id === selectedId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-left p-4 transition-colors ${
                      isSelected ? 'bg-slate-900 text-white' : 'hover:bg-slate-50 text-slate-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-sm truncate">
                        {c.otherParticipant?.fullName}
                      </div>
                      {c.unreadCount > 0 && (
                        <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-emerald-600 text-white shrink-0">
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className={`text-xs mt-0.5 truncate ${isSelected ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {c.subject}
                    </div>
                    <div className={`text-xs mt-1 truncate ${isSelected ? 'text-slate-300' : 'text-slate-500'}`}>
                      {c.lastMessagePreview}
                    </div>
                    <div className={`text-[11px] font-mono mt-1 ${isSelected ? 'text-slate-400' : 'text-slate-400'}`}>
                      {new Date(c.lastMessageAt).toLocaleString()}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Active Thread */}
        <div className="lg:col-span-8 flex flex-col justify-between">
          {!activeConv ? (
            <div className="flex-1 flex items-center justify-center p-10 text-sm text-slate-500">
              Select a conversation to view messages and coordinate pickup, delivery, or pricing.
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-display font-bold text-slate-900 text-sm">
                    {activeConv.otherParticipant?.fullName} ·{' '}
                    <span className="capitalize font-normal text-slate-500">
                      {activeConv.otherParticipant?.role}
                    </span>
                  </div>
                  <div className="text-xs text-emerald-700 font-medium mt-0.5">
                    {activeConv.subject}
                    {activeConv.bookingStatus ? ` · Booking ${activeConv.bookingStatus.replace('_', ' ')}` : ''}
                  </div>
                </div>
                {activeConv.bookingCode && (
                  <span className="font-mono text-xs font-semibold text-slate-700">
                    {activeConv.bookingCode}
                  </span>
                )}
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[390px] bg-slate-50/40">
                {loadingMsgs && messages.length === 0 ? (
                  <div className="text-xs text-slate-500 text-center py-6">Loading messages...</div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderId === dbUser?.id;
                    return (
                      <div key={m.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[78%] rounded-xl px-4 py-2.5 text-sm border ${
                            isMine
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-900 border-slate-200'
                          }`}
                        >
                          {m.proposedPriceNpr && (
                            <div
                              className={`text-xs font-mono font-semibold mb-1 ${
                                isMine ? 'text-emerald-300' : 'text-emerald-700'
                              }`}
                            >
                              Price Proposal: {formatNpr(m.proposedPriceNpr)}
                            </div>
                          )}
                          <p className="leading-relaxed whitespace-pre-wrap">{m.body}</p>
                          <div
                            className={`mt-1 text-[10px] font-mono flex items-center gap-2 ${
                              isMine ? 'text-slate-400 justify-end' : 'text-slate-400'
                            }`}
                          >
                            <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                            {isMine && <span>{m.isRead ? '· Read' : '· Sent'}</span>}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={handleSend} className="p-4 border-t border-slate-200 bg-white space-y-2">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Write pickup instructions, delivery time, or price discussion..."
                    className="flex-1 min-w-[200px] px-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                  <input
                    type="number"
                    min={100}
                    value={proposedPrice}
                    onChange={(e) => setProposedPrice(e.target.value)}
                    placeholder="Optional NPR"
                    className="w-32 px-3 py-2.5 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                  <button
                    type="submit"
                    disabled={sending || !text.trim()}
                    className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
