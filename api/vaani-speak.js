// POST /api/vaani-speak: turns a short reply into WAV speech with Bodhan AI.
import { ApiError, callProvider, credential, endpoint } from './_vaani.js';

export default endpoint(async ({ key, text, language }) => {
  if (typeof text !== 'string' || !text.trim() || text.length > 700) {
    throw new ApiError(400, 'Voice playback needs a short reply.');
  }
  const response = await callProvider('Bodhan AI', 'https://api.bodhan.ai/v1/audio/speech',
    credential(key, 'BODHAN_API_KEY', 'Bodhan AI'),
    JSON.stringify({
      model: 'indic-speak', input: text, voice: 'Sravani',
      instructions: JSON.stringify({ lang: language }),
    }));
  if (!response.headers.get('content-type')?.startsWith('audio/wav')) {
    throw new ApiError(502, 'Bodhan AI did not return WAV audio.');
  }
  return { audio: Buffer.from(await response.arrayBuffer()) };
});
