
import { useState, useRef, useEffect, useMemo } from 'react';
import PageHeader from '../../components/PageHeader';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../contexts/DataContext';
import {
  Send,
  Plus,
  Search,
  MessageCircle,
  Bell
} from 'lucide-react';

export default function LecturerMessages() {
  const { user } = useAuth();
  const { users, modules, enrolments, messages, sendMessage, markConversationRead } = useData();

  const [selectedConvo, setSelectedConvo] = useState(null);
  // Opening a conversation (or receiving a message in it) saves its read status to the database.
  useEffect(() => { if (selectedConvo) markConversationRead(selectedConvo); }, [selectedConvo, messages, markConversationRead]);
  const [newMsg, setNewMsg] = useState('');
  const [showCompose, setShowCompose] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [search, setSearch] = useState('');

  const bottomRef = useRef(null);
  const sendingRef = useRef(false);

  // Remove duplicate message records.
  const uniqueMessages = useMemo(() => {
    const seen = new Set();

    return messages.filter(message => {
      const uniqueKey = [
        message.fromId,
        message.toId,
        message.subject || '',
        message.body || '',
        message.timestamp || ''
      ].join('|');

      if (seen.has(uniqueKey)) {
        return false;
      }

      seen.add(uniqueKey);
      return true;
    });
  }, [messages]);

  // Get conversations belonging to the logged-in lecturer.
  const myMsgs = uniqueMessages.filter(
    message =>
      message.fromId === user?.id ||
      message.toId === user?.id
  );

  const convos = {};

  myMsgs.forEach(message => {
    const otherId =
      message.fromId === user?.id
        ? message.toId
        : message.fromId;

    if (!convos[otherId]) {
      convos[otherId] = [];
    }

    convos[otherId].push(message);
  });

  // Get students from lecturer's enrolled modules.
  const myModuleIds = modules
    .filter(module => module.lecturer === user?.id)
    .map(module => module.id);

  const myStudents = [
    ...new Set(
      enrolments
        .filter(enrolment =>
          myModuleIds.includes(enrolment.moduleId)
        )
        .map(enrolment => enrolment.studentId)
    )
  ]
    .map(id => users.find(person => person.id === id))
    .filter(Boolean);

  // Available contacts.
  const allContacts = users.filter(
    person =>
      person.id !== user?.id &&
      ['student', 'admin', 'success_officer'].includes(person.role)
  );

  // Search conversations.
  const filteredContacts = Object.entries(convos).filter(([id]) => {
    const contact = users.find(person => person.id === id);

    return (
      !search ||
      contact?.name?.toLowerCase().includes(search.toLowerCase())
    );
  });

  // Sort messages without modifying the original array.
  const convoMessages = selectedConvo
    ? [...(convos[selectedConvo] || [])].sort(
        (a, b) =>
          new Date(a.timestamp) - new Date(b.timestamp)
      )
    : [];

  const contactUser = selectedConvo
    ? users.find(person => person.id === selectedConvo)
    : null;

  // Count unread messages across all conversations.
  const totalUnread = myMsgs.filter(
    message =>
      message.toId === user?.id &&
      !message.read
  ).length;

  // Automatically scroll to the latest message.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: 'smooth'
    });
  }, [convoMessages.length]);

  // Send a message only once per submission.
  const handleSend = async () => {
    const messageText = newMsg.trim();

    if (
      !messageText ||
      !selectedConvo ||
      sendingRef.current
    ) {
      return;
    }

    sendingRef.current = true;

    try {
      const saved = await sendMessage(
        user.id,
        selectedConvo,
        `Re: ${convoMessages[0]?.subject || 'Message'}`,
        messageText
      );

      if (saved) setNewMsg('');
    } catch (error) {
      console.error('Error sending message:', error);
    } finally {
      sendingRef.current = false;
    }
  };

  // Compose a new conversation.
  const handleCompose = async () => {
    if (
      !composeTo ||
      !composeSubject.trim() ||
      !composeBody.trim() ||
      sendingRef.current
    ) {
      return;
    }

    sendingRef.current = true;

    try {
      const saved = await sendMessage(
        user.id,
        composeTo,
        composeSubject.trim(),
        composeBody.trim()
      );
      if (!saved) return; // keep the draft so the user can retry

      const recipient = composeTo;

      setShowCompose(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setSelectedConvo(recipient);
    } catch (error) {
      console.error('Error creating message:', error);
    } finally {
      sendingRef.current = false;
    }
  };

  // Format message time.
  const formatTime = timestamp => {
    const date = new Date(timestamp);

    return date.toLocaleTimeString('en-ZA', {
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  return (
    <div>
      <PageHeader
        title="Messages"
        subtitle="Communicate with students and colleagues"
        actions={
          <button
            className="btn btn-primary"
            onClick={() => setShowCompose(true)}
          >
            <Plus size={14} />
            New Message
          </button>
        }
      />

      <div className="page-body">
        <div
          className="card"
          style={{
            padding: 0,
            display: 'flex',
            height: 600,
            overflow: 'hidden'
          }}
        >
          {/* CONVERSATION SIDEBAR */}
          <div
            style={{
              width: 280,
              borderRight: '1px solid var(--surface-dark)',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {/* Search */}
            <div
              style={{
                padding: '12px 16px',
                borderBottom: '1px solid var(--surface-dark)'
              }}
            >
              <div className="search-wrap">
                <Search size={14} />

                <input
                  className="input-field"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search conversations..."
                  style={{
                    paddingLeft: 34,
                    fontSize: 13
                  }}
                />
              </div>
            </div>

            {/* Conversation list */}
            <div style={{ flex: 1, overflowY: 'auto' }}>
              {filteredContacts.length === 0 && (
                <div
                  style={{
                    padding: 24,
                    textAlign: 'center',
                    color: 'var(--text-muted)',
                    fontSize: 13
                  }}
                >
                  <MessageCircle
                    size={28}
                    style={{ marginBottom: 8, opacity: 0.5 }}
                  />

                  <div>No conversations yet.</div>
                  <div>Start by composing a message.</div>
                </div>
              )}

              {filteredContacts.map(([id, msgs]) => {
                const contact = users.find(
                  person => person.id === id
                );

                const sortedMessages = [...msgs].sort(
                  (a, b) =>
                    new Date(b.timestamp) -
                    new Date(a.timestamp)
                );

                const last = sortedMessages[0];

                const unread = msgs.filter(
                  message =>
                    message.toId === user?.id &&
                    !message.read
                ).length;

                return (
                  <div
                    key={id}
                    onClick={() => setSelectedConvo(id)}
                    className={`inbox-item ${
                      id === selectedConvo ? 'unread' : ''
                    }`}
                    style={{
                      padding: '12px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      cursor: 'pointer',
                      background:
                        id === selectedConvo
                          ? 'var(--surface-mid)'
                          : 'transparent'
                    }}
                  >
                    {/* Avatar */}
                    <div
                      className="avatar"
                      style={{
                        width: 36,
                        height: 36,
                        background: 'var(--gold)',
                        color: 'var(--navy)',
                        fontSize: 13,
                        flexShrink: 0
                      }}
                    >
                      {contact?.avatar}
                    </div>

                    {/* Contact details */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6
                        }}
                      >
                        <span
                          style={{
                            fontWeight: unread > 0 ? 700 : 600,
                            fontSize: 13,
                            color: 'var(--text-primary)'
                          }}
                        >
                          {contact?.name}
                        </span>

                        {/* Unread notification icon */}
                        {unread > 0 && (
                          <span
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 4,
                              color: '#DC6B45',
                              flexShrink: 0
                            }}
                            title={`${unread} unread messages`}
                          >
                            <MessageCircle size={15} />

                            <span
                              className="badge badge-danger"
                              style={{
                                fontSize: 9,
                                padding: '1px 5px'
                              }}
                            >
                              {unread}
                            </span>
                          </span>
                        )}
                      </div>

                      <div
                        style={{
                          fontSize: 12,
                          color:
                            unread > 0
                              ? 'var(--text-primary)'
                              : 'var(--text-muted)',
                          fontWeight: unread > 0 ? 600 : 400,
                          marginTop: 3,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {last?.body}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* My students */}
            <div
              style={{
                padding: '12px 16px',
                borderTop: '1px solid var(--surface-dark)'
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text-muted)',
                  marginBottom: 8
                }}
              >
                My Students
              </div>

              {myStudents.slice(0, 3).map(student => (
                <div
                  key={student.id}
                  onClick={() => setSelectedConvo(student.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '6px 0',
                    cursor: 'pointer'
                  }}
                >
                  <div
                    className="avatar"
                    style={{
                      width: 24,
                      height: 24,
                      background: 'var(--surface-mid)',
                      color: 'var(--text-secondary)',
                      fontSize: 10
                    }}
                  >
                    {student.avatar}
                  </div>

                  <span
                    style={{
                      fontSize: 12,
                      color: 'var(--text-secondary)'
                    }}
                  >
                    {student.name}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* CHAT AREA */}
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              minWidth: 0
            }}
          >
            {!selectedConvo ? (
              <div
                className="empty-state"
                style={{ flex: 1 }}
              >
                <MessageCircle size={36} />

                <h4>Select a conversation</h4>

                <p>
                  Choose a student or contact to start messaging.
                </p>
              </div>
            ) : (
              <>
                {/* Chat header */}
                <div
                  style={{
                    padding: '14px 20px',
                    borderBottom: '1px solid var(--surface-dark)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12
                  }}
                >
                  <div
                    className="avatar"
                    style={{
                      background: 'var(--gold)',
                      color: 'var(--navy)',
                      fontSize: 14
                    }}
                  >
                    {contactUser?.avatar}
                  </div>

                  <div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: 14
                      }}
                    >
                      {contactUser?.name}
                    </div>

                    <div
                      style={{
                        fontSize: 11,
                        color: 'var(--text-muted)'
                      }}
                    >
                      {contactUser?.role?.replace('_', ' ')}

                      {contactUser?.studentId
                        ? ` · ${contactUser.studentId}`
                        : ''}
                    </div>
                  </div>

                  <div style={{ marginLeft: 'auto' }}>
                    <MessageCircle
                      size={19}
                      color="var(--text-muted)"
                    />
                  </div>
                </div>

                {/* Messages */}
                <div
                  className="chat-messages"
                  style={{
                    flex: 1,
                    overflowY: 'auto'
                  }}
                >
                  {convoMessages.length === 0 && (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: 30,
                        color: 'var(--text-muted)'
                      }}
                    >
                      No messages yet. Start the conversation!
                    </div>
                  )}

                  {convoMessages.map((message, index) => {
                    const isSent =
                      message.fromId === user?.id;

                    return (
                      <div
                        key={
                          message.id ||
                          `${message.fromId}-${message.timestamp}-${index}`
                        }
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: isSent
                            ? 'flex-end'
                            : 'flex-start',
                          marginBottom: 12
                        }}
                      >
                        {message.subject && (
                          <div
                            style={{
                              fontSize: 11,
                              color: 'var(--text-muted)',
                              marginBottom: 4
                            }}
                          >
                            {message.subject}
                          </div>
                        )}

                        <div
                          className={`chat-bubble ${
                            isSent ? 'sent' : 'received'
                          }`}
                        >
                          {message.body}

                          <div className="chat-bubble-time">
                            {formatTime(message.timestamp)}
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  <div ref={bottomRef} />
                </div>

                {/* Message input */}
                <div className="chat-input-area">
                  <input
                    className="input-field"
                    style={{ flex: 1 }}
                    value={newMsg}
                    onChange={e => setNewMsg(e.target.value)}
                    onKeyDown={e => {
                      if (
                        e.key === 'Enter' &&
                        !e.shiftKey
                      ) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder="Type your message..."
                  />

                  <button
                    className="btn btn-primary"
                    onClick={handleSend}
                    disabled={!newMsg.trim()}
                    title="Send message"
                  >
                    <Send size={15} />
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* NEW MESSAGE MODAL */}
        {showCompose && (
          <div
            className="modal-overlay"
            onClick={() => setShowCompose(false)}
          >
            <div
              className="modal"
              onClick={e => e.stopPropagation()}
            >
              <div className="modal-header">
                <h3 className="modal-title">
                  New Message
                </h3>

                <button
                  className="btn btn-ghost btn-icon btn-sm"
                  onClick={() => setShowCompose(false)}
                >
                  ✕
                </button>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14
                }}
              >
                <div className="input-group">
                  <label className="input-label">
                    To
                  </label>

                  <select
                    className="input-field"
                    value={composeTo}
                    onChange={e => setComposeTo(e.target.value)}
                  >
                    <option value="">
                      Select recipient
                    </option>

                    {allContacts.map(contact => (
                      <option
                        key={contact.id}
                        value={contact.id}
                      >
                        {contact.name} (
                        {contact.role.replace('_', ' ')})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="input-group">
                  <label className="input-label">
                    Subject
                  </label>

                  <input
                    className="input-field"
                    value={composeSubject}
                    onChange={e =>
                      setComposeSubject(e.target.value)
                    }
                    placeholder="Subject..."
                  />
                </div>

                <div className="input-group">
                  <label className="input-label">
                    Message
                  </label>

                  <textarea
                    className="input-field"
                    value={composeBody}
                    onChange={e =>
                      setComposeBody(e.target.value)
                    }
                    rows={5}
                    placeholder="Write your message here..."
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    className="btn btn-primary"
                    onClick={handleCompose}
                    disabled={
                      !composeTo ||
                      !composeSubject.trim() ||
                      !composeBody.trim()
                    }
                  >
                    <Send size={14} />
                    Send Message
                  </button>

                  <button
                    className="btn btn-ghost"
                    onClick={() => setShowCompose(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
