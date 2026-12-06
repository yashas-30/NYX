import { invoke } from '@tauri-apps/api/core';
import { ChatMessage } from '@src/infrastructure/types';

export async function extractAndPersistMemories(
  messages: ChatMessage[],
  modelId: string,
  provider: string,
  apiKey: string
): Promise<number> {
  if (!messages || messages.length < 4) return 0;

  const recent = messages.slice(-15);
  const transcript = recent
    .map((m) => {
      const contentStr = typeof m.content === 'string' ? m.content : JSON.stringify(m.content);
      return `${(m.role || 'user').toUpperCase()}: ${contentStr.slice(0, 400)}`;
    })
    .join('\n');

  try {
    const existing = await invoke<Array<{ id: string; fact: string }>>('db_search_memories', {
      query: undefined,
      topK: 20,
    }).catch(() => []);

    const existingFactsList =
      existing && existing.length > 0
        ? `Existing User Memories:\n${existing.map((e) => `[ID: ${e.id}] ${e.fact}`).join('\n')}\n\n`
        : '';

    const systemPrompt = `You are a quiet, reflective memory extraction engine for NYX.
Analyze the conversation transcript below.
1. Extract durable, long-term personal facts and preferences about the user.
${existingFactsList}
If a preference updates or contradicts an existing memory, set action: "update" with replace_id.
Otherwise, set action: "add".

2. Extract key domain entities (technologies, projects, organizations, people) with their type and description.

Output ONLY a JSON object:
{
  "facts": [
    {"action": "add", "fact": "User prefers TypeScript strict mode", "category": "user_preference"}
  ],
  "entities": [
    {"name": "TypeScript", "type": "language", "description": "Primary programming language preferred by user"}
  ]
}
If nothing is discovered, return: {"facts": [], "entities": []}
Do not output markdown code fences, explanations, or any other prose.`;

    const rawResult = await invoke<string>('llm_oneshot_request', {
      req: {
        provider: provider || 'gemini',
        model_id: modelId || 'gemini-2.5-flash',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Conversation Excerpt:\n${transcript}` },
        ],
        api_key: apiKey || '',
        temperature: 0.1,
        max_tokens: 512,
        execution_mode: 'chat',
        web_search_enabled: false,
      },
    });

    if (!rawResult || !rawResult.trim()) return 0;

    let parsedPayload: { facts?: any[]; entities?: any[] } = {};
    const trimmed = rawResult.trim();
    const jsonStr =
      trimmed.indexOf('{') !== -1 && trimmed.lastIndexOf('}') !== -1
        ? trimmed.substring(trimmed.indexOf('{'), trimmed.lastIndexOf('}') + 1)
        : trimmed
            .replace(/```json/gi, '')
            .replace(/```/g, '')
            .trim();

    try {
      parsedPayload = JSON.parse(jsonStr);
    } catch {
      // Fallback for array response
      try {
        if (jsonStr.startsWith('[')) {
          parsedPayload = { facts: JSON.parse(jsonStr) };
        }
      } catch {
        return 0;
      }
    }

    const facts = Array.isArray(parsedPayload.facts) ? parsedPayload.facts : [];
    const entities = Array.isArray(parsedPayload.entities) ? parsedPayload.entities : [];

    let savedCount = 0;
    for (const item of facts) {
      if (item && typeof item.fact === 'string' && item.fact.trim().length >= 6) {
        try {
          if (item.action === 'update' && item.replace_id) {
            await invoke('db_delete_memory', { id: item.replace_id }).catch(() => {});
          }
          await invoke('db_add_memory', {
            id: null,
            fact: item.fact.trim(),
            category: item.category || 'user_preference',
            embedding: null,
          });
          savedCount++;
        } catch (dbErr) {
          console.debug('[MemoryExtractor] Failed to store memory fact:', dbErr);
        }
      }
    }

    for (const ent of entities) {
      if (ent && typeof ent.name === 'string' && ent.name.trim().length >= 2) {
        try {
          await invoke('db_upsert_entity', {
            entityName: ent.name.trim(),
            entityType: ent.type || 'concept',
            description: ent.description || '',
            confidence: 1.0,
          });
        } catch (entErr) {
          console.debug('[MemoryExtractor] Failed to upsert entity:', entErr);
        }
      }
    }

    return savedCount;
  } catch (err) {
    console.debug('[MemoryExtractor] Background memory extraction skipped:', err);
    return 0;
  }
}
