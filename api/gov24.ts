const BASE_URL = 'https://api.odcloud.kr/api/gov24/v3';
const ENDPOINTS = ['serviceList', 'serviceDetail'];

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const endpoint =
    url.searchParams.get('endpoint') ?? url.pathname.split('/').pop() ?? '';
  if (!ENDPOINTS.includes(endpoint)) {
    return Response.json({ error: 'not found' }, { status: 404 });
  }

  const userKey = request.headers.get('x-gov24-key');
  let key = (userKey ? decodeURIComponent(userKey) : process.env.GOV24_API_KEY ?? '').trim();
  if (!key) {
    return Response.json({ error: 'GOV24_API_KEY is not configured' }, { status: 503 });
  }
  // Encoding 키가 들어온 경우 이중 인코딩 방지
  if (/%[0-9A-Fa-f]{2}/.test(key)) key = decodeURIComponent(key);

  url.searchParams.delete('endpoint');
  url.searchParams.set('serviceKey', key);

  try {
    const res = await fetch(`${BASE_URL}/${endpoint}?${url.searchParams}`, {
      signal: AbortSignal.timeout(8000),
    });
    return new Response(res.body, {
      status: res.status,
      headers: { 'Content-Type': res.headers.get('Content-Type') ?? 'application/json' },
    });
  } catch {
    return Response.json({ error: 'gov24 request failed' }, { status: 502 });
  }
}
