/**
 * @file src/features/chat/index.ts
 * @description Barrel file exporting the public API of the chat feature.
 */

export { ChatPage } from './components/ChatPage';
export { SharedChatView } from './components/SharedChatView';
export { useChatLogic } from './hooks/useChatLogic';
export { useChatPipeline } from './hooks/useChatPipeline';
export { useChatSessions } from '@src/shared/hooks/useChatSessions';
