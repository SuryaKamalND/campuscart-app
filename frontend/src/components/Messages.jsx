'use client';

import { useCallback, useEffect, useState } from 'react';
import { clientApi } from '@/lib/clientApi';
import { createSocket } from '@/lib/socket';
import ChatWindow from './ChatWindow';
import styles from './Messages.module.css';

export default function Messages({ me, initial, selected }) {
  const [conversations, setConversations] = useState(initial);
  const [openId, setOpenId] = useState(initial.some((c) => c.id === selected) ? selected : null);
  const [socket, setSocket] = useState(null);
  const [online, setOnline] = useState(true);

  useEffect(() => {
    const connection = createSocket({ loggedIn: true });
    const reload = () => clientApi('/conversations').then(setConversations, () => {});
    connection.on('connect', () => setOnline(true));
    connection.on('disconnect', () => setOnline(false));
    connection.on('connect_error', () => setOnline(false));
    connection.on('conversation:updated', reload); // also shows chats that are new
    setSocket(connection);
    return () => connection.disconnect();
  }, []);

  const close = useCallback(() => setOpenId(null), []);
  const open = conversations.find((c) => c.id === openId);

  return (
    <div className={styles.layout} data-open={Boolean(open)}>
      <ul className={styles.list} aria-label="Conversations">
        {conversations.length === 0 && <li className="muted">No messages yet. Open an item and start a chat.</li>}
        {conversations.map((c) => (
          <li key={c.id}>
            <button type="button" aria-current={c.id === openId} onClick={() => setOpenId(c.id)}>
              <strong>{c.otherName}</strong>
              <span className="small">{c.listing.title}</span>
              <span className="muted small">{c.lastMessage?.text ?? 'No messages yet'}</span>
            </button>
          </li>
        ))}
      </ul>
      {open && socket
        ? <ChatWindow key={open.id} me={me} conversation={open} socket={socket} online={online} onClose={close} />
        : <p className={`muted ${styles.empty}`}>Choose a conversation</p>}
    </div>
  );
}
