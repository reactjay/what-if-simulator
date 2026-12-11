import { proxyCoinGecko } from './_lib/coingecko.js';

export default async function handler(req: any, res: any) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.searchParams.get('p') || '';
  const out = await proxyCoinGecko(p, url.searchParams);
  res.setHeader('content-type', 'application/json');
  res.setHeader('x-data-source', out.source);
  if (out.status === 200) res.setHeader('cache-control', 's-maxage=120, stale-while-revalidate=600');
  res.status(out.status).send(out.body);
}
