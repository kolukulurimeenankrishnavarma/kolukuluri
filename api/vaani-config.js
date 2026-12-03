// GET /api/vaani-config: tells the page which provider keys the server already has.
import { endpoint } from './_vaani.js';

export default endpoint(async () => ({
  deepseek: Boolean(process.env.DEEPSEEK_API_KEY),
  bodhan: Boolean(process.env.BODHAN_API_KEY),
}), { method: 'GET' });
