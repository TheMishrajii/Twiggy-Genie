import { initDb } from './lib/db';
import { app } from './lib/app';
await initDb();
app.listen(Number(process.env.PORT ?? 3000), () => console.log('Twiggy Genie ready'));
