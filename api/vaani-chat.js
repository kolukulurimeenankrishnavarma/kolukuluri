// POST /api/vaani-chat: sends a message plus recent history to DeepSeek.
import { ApiError, callProvider, credential, endpoint } from './_vaani.js';

const MAX_TEXT = 4000;
const MAX_HISTORY = 12;

function cleanHistory(history) {
  return history.slice(-MAX_HISTORY)
    .filter(m => m && ['user', 'assistant'].includes(m.role) && typeof m.content === 'string')
    .map(({ role, content }) => ({ role, content: content.slice(0, MAX_TEXT) }));
}

export default endpoint(async ({ key, text, history, language, spoken }) => {
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT || !Array.isArray(history)) {
    throw new ApiError(400, 'Enter a message of up to 4,000 characters.');
  }
  const replyLanguage = language === 'te' ? 'Telugu in Telugu script' : 'English';
  const system = `Reply in ${replyLanguage} as a helpful assistant.` +
    (spoken ? ' Use plain text and at most two short, conversational sentences.' : '');

  const response = await callProvider('DeepSeek', 'https://api.deepseek.com/chat/completions',
    credential(key, 'DEEPSEEK_API_KEY', 'DeepSeek'),
    JSON.stringify({
      model: 'deepseek-flash',
      thinking: { type: 'disabled' },
      max_tokens: spoken ? 240 : 1200,
      messages: [{ role: 'system', content: system }, ...cleanHistory(history), { role: 'user', content: text }],
    }));
  const reply = (await response.json()).choices?.[0]?.message?.content?.trim();
  if (!reply) throw new ApiError(502, 'DeepSeek returned an empty reply.');
  return { text: reply };
});
