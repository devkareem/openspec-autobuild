import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { thingFrom } from './add-form.js';
import { PackingList } from './list.js';
import { page } from './page.js';

const style = readFileSync(new URL('style.css', import.meta.url));

const formOf = async (request) => new URLSearchParams(await text(request));

export function createApp() {
  const list = new PackingList();

  const show = (response, status = 200, message = '') => {
    response.writeHead(status, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    });
    response.end(page(list.things, message));
  };
  const backToPage = (response) => response.writeHead(303, { location: '/' }).end();

  const routes = {
    'GET /': (request, response) => show(response),

    'GET /style.css': (request, response) => {
      response.writeHead(200, { 'content-type': 'text/css; charset=utf-8' }).end(style);
    },

    'POST /things': async (request, response) => {
      const { thing, missing } = thingFrom(await formOf(request));
      if (missing) return show(response, 400, missing);
      list.add(thing);
      backToPage(response);
    },

    'POST /packed': async (request, response) => {
      const form = await formOf(request);
      list.setPacked(form.getAll('packed').map(Number));
      backToPage(response);
    },

    'POST /remove': async (request, response) => {
      const form = await formOf(request);
      list.remove(Number(form.get('id')));
      backToPage(response);
    },
  };

  return createServer(async (request, response) => {
    const route = routes[`${request.method} ${request.url.split('?')[0]}`];
    if (!route) return response.writeHead(404).end('This page does not exist.');
    try {
      await route(request, response);
    } catch (error) {
      console.error(error);
      response.writeHead(500).end('Something went wrong. The terminal of the server says more.');
    }
  });
}
