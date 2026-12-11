import { createApp } from './app.js';
import { connect } from './db.js';

const port = Number(process.env.PORT) || 4100;
await connect();
createApp({ serveClient: true }).listen(port, () => console.log(`GATP Planner API on http://localhost:${port}`));
