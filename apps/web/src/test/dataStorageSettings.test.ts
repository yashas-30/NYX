import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useChatStore } from '../stores/useChatStore';

describe('Data & Storage - Chat History & Cache Clearing', () => {
  beforeEach(() => {
    localStorage.clear();
    useChatStore.setState({
      regularSessions: [
        {
          id: 'test-session-1',
          title: 'Session 1',
          messages: [
            { id: 'm1', role: 'user', content: 'Hello', timestamp: Date.now() },
            { id: 'm2', role: 'assistant', content: 'Hi there', timestamp: Date.now() },
          ],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        {
          id: 'test-session-2',
          title: 'Session 2',
          messages: [
            { id: 'm3', role: 'user', content: 'How are you?', timestamp: Date.now() },
          ],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ],
      activeSid: 'test-session-1',
      folders: [
        { id: 'f1', name: 'Work', createdAt: Date.now() },
      ],
    });
    localStorage.setItem('nyx-chat-sessions', JSON.stringify([{ id: 'test-session-1' }]));
  });

  it('clears all sessions, activeSid, and folders when clearAllHistory is called', () => {
    expect(useChatStore.getState().regularSessions.length).toBe(2);
    expect(useChatStore.getState().activeSid).toBe('test-session-1');
    expect(useChatStore.getState().folders.length).toBe(1);
    expect(localStorage.getItem('nyx-chat-sessions')).not.toBeNull();

    useChatStore.getState().clearAllHistory();

    expect(useChatStore.getState().regularSessions).toEqual([]);
    expect(useChatStore.getState().activeSid).toBeNull();
    expect(useChatStore.getState().folders).toEqual([]);
    expect(localStorage.getItem('nyx-chat-sessions')).toBeNull();
  });

  it('reacts to global nyx:chat-history-cleared window event and wipes in-memory store', () => {
    expect(useChatStore.getState().regularSessions.length).toBe(2);

    window.dispatchEvent(new CustomEvent('nyx:chat-history-cleared'));

    expect(useChatStore.getState().regularSessions).toEqual([]);
    expect(useChatStore.getState().activeSid).toBeNull();
    expect(useChatStore.getState().folders).toEqual([]);
    expect(localStorage.getItem('nyx-chat-sessions')).toBeNull();
  });
});
