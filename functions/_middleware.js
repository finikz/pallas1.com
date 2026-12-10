export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (url.hostname === 'pallas1.pages.dev') {
    const target = new URL(url.pathname + url.search, 'https://pallas1.com');
    return Response.redirect(target.toString(), 301);
  }
  const response = await context.next();
  if (url.hostname.endsWith('.pallas1.pages.dev')) {
    const headers = new Headers(response.headers);
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
  return response;
}
