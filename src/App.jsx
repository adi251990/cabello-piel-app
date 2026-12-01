import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import {
  apiCall,
  isLiveFirestoreEnabled,
  subscribeLiveChats,
  subscribeLiveMessages,
  subscribeLiveTyping,
} from './services/api';
import LoginScreen from './components/LoginScreen';
import Sidebar from './components/Sidebar';
import ChatWindow from './components/ChatWindow';
import AdminModal from './components/AdminModal';

const PAGE_SIZE = 30;
const SIDEBAR_MIN_WIDTH = 260;
const SIDEBAR_MAX_WIDTH = 560;

function getMaxSidebarWidth() {
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, window.innerWidth - 360));
}

function playNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1174, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.22);
  } catch {
    // Ignore autoplay restrictions
  }
}

function ChatAppShell() {
  const { session, updateSessionProfile } = useAuth();
  const { refreshSettings } = useSettings();
  const [chats, setChats] = useState([]);
  const [team, setTeam] = useState({});
  const [activeChatId, setActiveChatId] = useState(null);
  const [activeChatFallback, setActiveChatFallback] = useState(null);
  const [messages, setMessages] = useState([]);
  const [typingUsers, setTypingUsers] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const savedWidth = Number(localStorage.getItem('cpchat_sidebar_width'));
    return Number.isFinite(savedWidth)
      ? Math.max(SIDEBAR_MIN_WIDTH, Math.min(getMaxSidebarWidth(), savedWidth))
      : 340;
  });
  const [isResizingSidebar, setIsResizingSidebar] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(
    () => localStorage.getItem('cpchat_sound') !== 'off'
  );

  const prevUnreadTotalRef = useRef(0);
  const activeChatIdRef = useRef(null);
  const lastAckedDeliveredRef = useRef({});
  const resizeStartRef = useRef(null);
  const sidebarWidthRef = useRef(sidebarWidth);

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
  }, [activeChatId]);

  const handleSidebarResize = useCallback((event) => {
    const resizeStart = resizeStartRef.current;
    if (!resizeStart) return;
    const maxWidth = getMaxSidebarWidth();
    const width = Math.max(
      SIDEBAR_MIN_WIDTH,
      Math.min(maxWidth, resizeStart.width + event.clientX - resizeStart.x)
    );
    sidebarWidthRef.current = width;
    setSidebarWidth(width);
  }, []);

  const stopSidebarResize = useCallback(() => {
    if (!resizeStartRef.current) return;
    resizeStartRef.current = null;
    setIsResizingSidebar(false);
    localStorage.setItem('cpchat_sidebar_width', String(sidebarWidthRef.current));
  }, []);

  useEffect(() => {
    if (!isResizingSidebar) return undefined;
    window.addEventListener('pointermove', handleSidebarResize);
    window.addEventListener('pointerup', stopSidebarResize);
    window.addEventListener('pointercancel', stopSidebarResize);
    return () => {
      window.removeEventListener('pointermove', handleSidebarResize);
      window.removeEventListener('pointerup', stopSidebarResize);
      window.removeEventListener('pointercancel', stopSidebarResize);
    };
  }, [isResizingSidebar, handleSidebarResize, stopSidebarResize]);

  const startSidebarResize = (event) => {
    if (window.innerWidth <= 760) return;
    event.preventDefault();
    resizeStartRef.current = { x: event.clientX, width: sidebarWidth };
    setIsResizingSidebar(true);
  };

  const resizeSidebarWithKeyboard = (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const direction = event.key === 'ArrowRight' ? 1 : -1;
    const width = Math.max(
      SIDEBAR_MIN_WIDTH,
      Math.min(getMaxSidebarWidth(), sidebarWidth + direction * 20)
    );
    sidebarWidthRef.current = width;
    setSidebarWidth(width);
    localStorage.setItem('cpchat_sidebar_width', String(width));
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('cpchat_sound', next ? 'on' : 'off');
      if (next && 'Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      return next;
    });
  };

  const activeChat = useMemo(() => {
    if (!activeChatId) return null;
    return chats.find((c) => c.chat === activeChatId) || activeChatFallback;
  }, [activeChatId, chats, activeChatFallback]);

  const ackDeliveredChats = useCallback(
    (nextChats) => {
      if (!session || !Array.isArray(nextChats) || !nextChats.length) return;
      const deliveredMap = {};
      nextChats.forEach((c) => {
        if (
          c.unreadCount > 0 &&
          c.time &&
          (!c.myDeliveredAt || c.time > c.myDeliveredAt) &&
          (!lastAckedDeliveredRef.current[c.chat] || c.time > lastAckedDeliveredRef.current[c.chat])
        ) {
          deliveredMap[c.chat] = c.time;
          lastAckedDeliveredRef.current[c.chat] = c.time;
        }
      });
      if (Object.keys(deliveredMap).length > 0) {
        apiCall({ a: 'markDelivered', deliveredMap }, session).catch(() => {});
      }
    },
    [session]
  );

  const loadList = useCallback(async () => {
    if (!session) return;
    try {
      const res = await apiCall({ a: 'list' }, session);
      const nextChats = res.chats || [];
      setTeam(res.team || {});
      setChats(nextChats);
      ackDeliveredChats(nextChats);

      const totalUnread = nextChats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
      if (totalUnread > prevUnreadTotalRef.current && soundEnabled) {
        playNotificationChime();
        if (
          document.hidden &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          new Notification('Cabello-Piel Clinic Chat', {
            body: `You have ${totalUnread} unread message${totalUnread > 1 ? 's' : ''}.`,
            icon: './clinic-logo.jpg',
          });
        }
      }
      prevUnreadTotalRef.current = totalUnread;
    } catch {
      // Transient polling errors ignored
    }
  }, [session, soundEnabled]);

  const markChatRead = useCallback(
    async (chatId) => {
      if (!session || !chatId) return;
      try {
        await apiCall({ a: 'markRead', chat: chatId }, session);
        setChats((prev) =>
          prev.map((c) => (c.chat === chatId ? { ...c, unreadCount: 0 } : c))
        );
      } catch {
        // Ignore if remote backend does not implement markRead
      }
    },
    [session]
  );

  const loadMessages = useCallback(
    async (chatId) => {
      if (!session || !chatId) return;
      setLoadingMsgs(true);
      try {
        const res = await apiCall({ a: 'fetch', chat: chatId, limit: PAGE_SIZE }, session);
        if (activeChatIdRef.current !== chatId) return;
        setMessages(res.msgs || []);
        setHasMore(Boolean(res.hasMore));
        markChatRead(chatId);
      } catch {
        // Ignore transient errors
      } finally {
        if (activeChatIdRef.current === chatId) {
          setLoadingMsgs(false);
        }
      }
    },
    [session, markChatRead]
  );

  const loadOlderMessages = useCallback(async () => {
    if (!session || !activeChatId || !messages.length || loadingOlder) return;
    const chatId = activeChatId;
    setLoadingOlder(true);
    try {
      const oldestTime = messages[0].time;
      const res = await apiCall(
        { a: 'fetch', chat: chatId, limit: PAGE_SIZE, before: oldestTime },
        session
      );
      if (activeChatIdRef.current !== chatId) return;
      const older = res.msgs || [];
      setMessages((prev) => [...older, ...prev]);
      setHasMore(Boolean(res.hasMore));
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingOlder(false);
    }
  }, [session, activeChatId, messages, loadingOlder]);

  const loadTyping = useCallback(
    async (chatId) => {
      if (!session || !chatId || isLiveFirestoreEnabled()) return;
      try {
        const res = await apiCall({ a: 'getTyping', chat: chatId }, session);
        if (activeChatIdRef.current === chatId) {
          setTypingUsers(res.typingUsers || []);
        }
      } catch {
        // Ignore if remote backend does not implement getTyping
      }
    },
    [session]
  );

  const handleTyping = useCallback(
    async (chatId, isTyping) => {
      if (!session || !chatId) return;
      try {
        await apiCall({ a: 'typing', chat: chatId, isTyping }, session);
      } catch {
        // Ignore transient typing indicator errors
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
      setTypingUsers([]);
      setHasMore(false);
      prevUnreadTotalRef.current = 0;
      lastAckedDeliveredRef.current = {};
      return;
    }
    loadList();
    if (isLiveFirestoreEnabled()) {
      const unsubChats = subscribeLiveChats(session, ({ chats: nextChats, team: nextTeam }) => {
        setTeam(nextTeam || {});
        setChats(nextChats || []);
        ackDeliveredChats(nextChats || []);
        const totalUnread = (nextChats || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0);
        if (totalUnread > prevUnreadTotalRef.current && soundEnabled) {
          playNotificationChime();
        }
        prevUnreadTotalRef.current = totalUnread;
      });
      const unsubMsgs = activeChatId
        ? subscribeLiveMessages(activeChatId, PAGE_SIZE, ({ msgs: liveMsgs, hasMore: more }) => {
            if (activeChatIdRef.current !== activeChatId) return;
            setMessages(liveMsgs || []);
            setHasMore(Boolean(more));
            markChatRead(activeChatId);
          })
        : () => {};
      const unsubTyping = activeChatId
        ? subscribeLiveTyping(activeChatId, session.mobile, (activeTypers) => {
            if (activeChatIdRef.current !== activeChatId) return;
            setTypingUsers(activeTypers || []);
          })
        : () => {};
      const settingsTimer = setInterval(() => {
        refreshSettings();
      }, 30000);
      return () => {
        unsubChats();
        unsubMsgs();
        unsubTyping();
        clearInterval(settingsTimer);
      };
    }

    const timer = setInterval(() => {
      loadList();
      refreshSettings();
      if (activeChatId) {
        loadMessages(activeChatId);
        loadTyping(activeChatId);
      }
    }, 6000);

    const onStorage = (e) => {
      if (e.key === 'cpchat_local_db_v1') {
        loadList();
        refreshSettings();
        if (activeChatId) {
          loadMessages(activeChatId);
          loadTyping(activeChatId);
        }
      }
    };
    const onVisibilityChange = () => {
      if (document.hidden) return;
      loadList();
      refreshSettings();
      if (activeChatId) {
        loadMessages(activeChatId);
        loadTyping(activeChatId);
      }
    };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(timer);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [session, activeChatId, loadList, loadMessages, loadTyping, refreshSettings, markChatRead, soundEnabled]);

  const handleSelectChat = (chatObj) => {
    if (chatObj.chat === activeChatIdRef.current) {
      markChatRead(chatObj.chat);
      return;
    }
    activeChatIdRef.current = chatObj.chat;
    setActiveChatId(chatObj.chat);
    setActiveChatFallback(chatObj);
    setMessages([]);
    setTypingUsers([]);
    setHasMore(false);
    loadMessages(chatObj.chat);
    loadTyping(chatObj.chat);
  };

  const handleSendMessage = async (chatId, text, file, replyTo, previewUrl = '') => {
    const cleanText = String(text || '').trim();
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const optimisticMsg = {
      id: tempId,
      chat: chatId,
      from: session.mobile,
      name: session.name,
      role: session.role,
      text: cleanText,
      fileId: file ? tempId : '',
      fileName: file?.name || '',
      mime: file?.mime || '',
      fileUrl: previewUrl || '',
      time: nowIso,
      replyTo: replyTo || null,
      pending: true,
    };

    if (activeChatIdRef.current === chatId) {
      setMessages((prev) => [...prev, optimisticMsg]);
    }
    setChats((prev) =>
      prev.map((c) =>
        c.chat === chatId
          ? {
              ...c,
              text: cleanText || (file?.name ? `📎 ${file.name}` : c.text),
              time: nowIso,
              unreadCount: 0,
            }
          : c
      )
    );

    try {
      await apiCall({ a: 'send', chat: chatId, text, file, replyTo }, session);
      if (!isLiveFirestoreEnabled()) {
        await Promise.all([loadMessages(chatId), loadList()]);
      }
    } catch (err) {
      if (activeChatIdRef.current === chatId) {
        setMessages((prev) => prev.filter((m) => m.id !== tempId));
      }
      throw err;
    }
  };

  const handleReactMessage = async (chatId, messageId, emoji) => {
    await apiCall({ a: 'reactMessage', chat: chatId, messageId, emoji }, session);
    await loadMessages(chatId);
  };

  const handleDeleteMessage = async (chatId, messageId) => {
    await apiCall({ a: 'deleteMessage', chat: chatId, messageId }, session);
    await Promise.all([loadMessages(chatId), loadList()]);
  };

  const handleArchiveChat = async (chatId, archived) => {
    try {
      await apiCall({ a: 'archiveChat', chat: chatId, archived }, session);
      if (!isLiveFirestoreEnabled()) {
        await loadList();
      }
    } catch (err) {
      alert(err.message || 'Could not update archive status.');
    }
  };

  const handleDeleteArchivedChat = async (chatId, title = '') => {
    if (
      !window.confirm(
        `Permanently delete archived chat${title ? ` with ${title}` : ''}? This will remove all messages and files from the database and cannot be undone.`
      )
    ) {
      return;
    }
    try {
      await apiCall({ a: 'deleteArchivedChat', chat: chatId }, session);
      if (activeChatIdRef.current === chatId) {
        activeChatIdRef.current = null;
        setActiveChatId(null);
        setActiveChatFallback(null);
        setMessages([]);
        setTypingUsers([]);
        setHasMore(false);
      }
      if (!isLiveFirestoreEnabled()) {
        await loadList();
      }
    } catch (err) {
      alert(err.message || 'Could not delete archived chat.');
    }
  };

  const handleToggleAvailability = async () => {
    if (!session) return;
    const nextAvailable = session.available === false;
    try {
      const res = await apiCall({ a: 'availability', available: nextAvailable }, session);
      updateSessionProfile({ available: res.available });
      loadList();
    } catch {
      updateSessionProfile({ available: nextAvailable });
    }
  };

  if (!session) {
    return <LoginScreen />;
  }

  return (
    <div
      className={`app-shell ${activeChat ? 'in-chat' : ''} ${
        isResizingSidebar ? 'resizing-sidebar' : ''
      }`}
      style={{ '--sidebar-width': `${sidebarWidth}px` }}
    >
      <Sidebar
        chats={chats}
        team={team}
        activeChatId={activeChat?.chat}
        onSelectChat={handleSelectChat}
        onOpenAdmin={() => setShowAdmin(true)}
        soundEnabled={soundEnabled}
        onToggleSound={toggleSound}
        onToggleAvailability={handleToggleAvailability}
        onArchiveChat={handleArchiveChat}
        onDeleteArchivedChat={handleDeleteArchivedChat}
      />
      <div
        className="sidebar-resizer"
        role="separator"
        aria-label="Resize chat sidebar"
        aria-orientation="vertical"
        aria-valuemin={SIDEBAR_MIN_WIDTH}
        aria-valuemax={getMaxSidebarWidth()}
        aria-valuenow={sidebarWidth}
        tabIndex={0}
        onPointerDown={startSidebarResize}
        onKeyDown={resizeSidebarWithKeyboard}
      />
      <ChatWindow
        chat={activeChat}
        team={team}
        messages={messages}
        typingUsers={typingUsers}
        hasMore={hasMore}
        loadingMsgs={loadingMsgs}
        loadingOlder={loadingOlder}
        onLoadOlder={loadOlderMessages}
        onBack={() => {
          setActiveChatId(null);
          setActiveChatFallback(null);
          setTypingUsers([]);
        }}
        onSendMessage={handleSendMessage}
        onTyping={handleTyping}
        onRefreshMsgs={() => activeChat && loadMessages(activeChat.chat)}
        onReactMessage={handleReactMessage}
        onDeleteMessage={handleDeleteMessage}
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
