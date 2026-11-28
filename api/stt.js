// Vercel serverless function -> shared handler (key stays on the server)
import { handleApi } from '../server/handler.js';
export default function handler(req, res) {
  return handleApi(req, res);
}
