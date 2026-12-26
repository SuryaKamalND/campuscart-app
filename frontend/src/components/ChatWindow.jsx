'use client';

// CONCEPT: WebSocket / real-time communication (chat in the browser)
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { clientApi } from '@/lib/clientApi';
import styles from './Messages.module.css';

// Merged by id, so a message that arrives twice is shown once. Ids sort by time.
const merge = (old, added) => [...new Map([...old, ...added].map((m) => [m.id, m])).values()].sort((a, b) => (a.id < b.id ? -1 : 1));

export default function ChatWindow({ me, conversation, socket, online, onClose }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const lastId = useRef(null);
  const end = useRef(null);
  const { id } = conversation;

  useEffect(() => {
    lastId.current = messages.at(-1)?.id ?? null;
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [messages]);

  useEffect(() => {
    let active = true;
    const add = (list) => { if (active) setMessages((old) => merge(old, list)); };

    // Runs now and after every reconnection. Join first, then load: nothing falls between the two.
    async function sync() {
      const joined = await socket.timeout(8000).emitWithAck('conversation:join', id).catch(() => ({ ok: false, error: 'No connection' }));
      if (!active) return;
      if (!joined.ok) { setError(joined.error); return; }
      setError('');
      try {
        let page;
        do { // only what is missing, 50 at a time
          const after = lastId.current;
          page = await clientApi(`/conversations/${id}/messages${after ? `?after=${after}` : ''}`);
          add(page);
          if (!after) break;
          lastId.current = page.at(-1)?.id ?? after;
        } while (active && page.length === 50);
      } catch (err) {
        if (active) setError(err.message);
      }
    }
    const receive = (message) => { if (message.conversationId === id) add([message]); };

    socket.on('connect', sync);
    socket.on('message:new', receive);
    if (socket.connected) sync();
    return () => {
      active = false;
      socket.off('connect', sync);
      socket.off('message:new', receive);
      socket.emit('conversation:leave', id);
    };
  }, [socket, id]);

  async function send(event) {
    event.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    setError('');
    // The same clientId for every try: if only the answer got lost, the server doesn't save it twice.
    const payload = { conversationId: id, text: value, clientId: crypto.randomUUID() };
    let reply;
    for (let attempt = 0; attempt < 3 && !reply; attempt += 1) {
      reply = await socket.timeout(5000).emitWithAck('message:send', payload).catch(() => null);
    }
    if (reply?.ok) {
      setMessages((old) => merge(old, [reply.message]));
      setText('');
    } else {
      setError(reply?.error ?? 'Not sent. Check your connection and try again.');
    }
    setSending(false);
  }

  return (
    <section className={styles.chat} aria-label={`Chat with ${conversation.otherName}`}>
      <div className={styles.top}>
        <button type="button" className={styles.back} onClick={onClose}>Back</button>
        <div><strong>{conversation.otherName}</strong><br /><Link className="small" href={`/listings/${conversation.listing.id}`}>{conversation.listing.title}</Link></div>
      </div>
      <ol className={styles.messages} aria-live="polite">
        {messages.map((m) => <li key={m.id} data-mine={m.sender === me.id}>{m.text}</li>)}
        <li ref={end} className={styles.end} aria-hidden="true" />
      </ol>
      {!online && <p className="small muted">Reconnecting…</p>}
      {error && <p role="alert" className="alert">{error}</p>}
      <form className={styles.send} onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} aria-label="Message" placeholder="Write a message" autoComplete="off" />
        <button className="primary" disabled={sending || !text.trim()}>Send</button>
      </form>
    </section>
  );
}
