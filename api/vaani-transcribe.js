// POST /api/vaani-transcribe: turns a short WAV recording (base64) into text with Bodhan AI.
import { ApiError, callProvider, credential, endpoint } from './_vaani.js';

const MAX_BYTES = 3_000_000;

function isWav(buffer) {
  return buffer.length > 44 && buffer.length <= MAX_BYTES &&
    buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WAVE';
}

export default endpoint(async ({ key, audio, language }) => {
  const wav = Buffer.from(typeof audio === 'string' ? audio : '', 'base64');
  if (!isWav(wav)) throw new ApiError(400, 'Record a short WAV clip.');

  const form = new FormData();
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'recording.wav');
  form.append('model', 'indic-transcribe');
  form.append('language', language);
  const response = await callProvider('Bodhan AI', 'https://api.bodhan.ai/v1/audio/transcriptions',
    credential(key, 'BODHAN_API_KEY', 'Bodhan AI'), form);
  const { text } = await response.json();
  if (typeof text !== 'string' || !text.trim()) throw new ApiError(422, 'No speech detected. Try recording again.');
  return { text: text.trim() };
});
