import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const app = createApp();

app.on('error', (error) => {
  const taken = `Port ${port} is taken. Choose another one with the variable PORT.`;
  console.error(error.code === 'EADDRINUSE' ? taken : error.message);
  process.exitCode = 1;
});

app.listen(port, '127.0.0.1', () => {
  console.log(`The packing list is on http://127.0.0.1:${app.address().port}`);
});
