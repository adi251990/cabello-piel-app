import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { apiCall } from './services/api';
import LoginScreen from './components/LoginScreen';
import Sidebar from './components/Sidebar';
import ChatWindow from './components/ChatWindow';
import AdminModal from './components/AdminModal';

function ChatAppShell() {
  const { session } = useAuth();
  const { refreshSettings } = useSettings();
  const [chats, setChats] = useState([]);
  const [team, setTeam] = useState({});
  const [activeChatId, setActiveChatId] = useState(null);
  const [activeChatFallback, setActiveChatFallback] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);

  const activeChat = useMemo(() => {
    if (!activeChatId) return null;
    return chats.find((c) => c.chat === activeChatId) || activeChatFallback;
  }, [activeChatId, chats, activeChatFallback]);

  const loadList = useCallback(async () => {
    if (!session) return;
    try {
      const res = await apiCall({ a: 'list' }, session);
      setTeam(res.team || {});
      setChats(res.chats || []);
    } catch {
      // Transient polling errors ignored
    }
  }, [session]);

  const loadMessages = useCallback(
    async (chatId) => {
      if (!session || !chatId) return;
      setLoadingMsgs(true);
      try {
        const res = await apiCall({ a: 'fetch', chat: chatId }, session);
        setMessages(res.msgs || []);
      } catch {
        // Ignore transient errors
      } finally {
        setLoadingMsgs(false);
      }
    },
    [session]
  );

  useEffect(() => {
    if (!session) {
      setActiveChatId(null);
      setActiveChatFallback(null);
      setChats([]);
      setMessages([]);
      return;
    }
    loadList();
    const timer = setInterval(() => {
      loadList();
      refreshSettings();
      if (activeChatId) {
        loadMessages(activeChatId);
      }
    }, 6000);

    // Instant cross-tab sync when testing Doctor + Patient in two tabs
    const onStorage = (e) => {
      if (e.key === 'cpchat_local_db_v1') {
        loadList();
        refreshSettings();
        if (activeChatId) {
          loadMessages(activeChatId);
        }
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      clearInterval(timer);
      window.removeEventListener('storage', onStorage);
    };
  }, [session, activeChatId, loadList, loadMessages, refreshSettings]);

  const handleSelectChat = (chatObj) => {
    setActiveChatId(chatObj.chat);
    setActiveChatFallback(chatObj);
    setMessages([]);
    loadMessages(chatObj.chat);
  };

  const handleSendMessage = async (chatId, text, file) => {
    await apiCall({ a: "send", chat: chatId, text, file }, session);
    await Promise.all([loadMessages(chatId), loadList()]);
  };

  if (!session) {
    return <LoginScreen />;
  }

  return (
    <div className={`app-shell ${activeChat ? 'in-chat' : ''}`}>
      <Sidebar
        chats={chats}
        team={team}
        activeChatId={activeChat?.chat}
        onSelectChat={handleSelectChat}
        onOpenAdmin={() => setShowAdmin(true)}
      />
      <ChatWindow
        chat={activeChat}
        team={team}
        messages={messages}
        loadingMsgs={loadingMsgs}
        onBack={() => {
          setActiveChatId(null);
          setActiveChatFallback(null);
        }}
        onSendMessage={handleSendMessage}
        onRefreshMsgs={() => activeChat && loadMessages(activeChat.chat)}
      />
      {showAdmin && <AdminModal onClose={() => setShowAdmin(false)} />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <SettingsProvider>
        <ChatAppShell />
      </SettingsProvider>
    </AuthProvider>
  );
}
