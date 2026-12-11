// Vercel serverless entry: every /api/* request is handled by the Express app.
import { createApp } from '../server/src/app.js';

export default createApp();
