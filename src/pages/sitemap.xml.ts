/// <reference types="vite/client" />
import type { APIRoute } from 'astro';

const DEFAULT_LASTMOD = '2026-12-26';

// Update a route's date here when its page content changes materially.
const ROUTE_LASTMOD: Record<string, string> = {};

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function pageFileToPath(filePath: string): string {
  const withoutPrefix = filePath.replace(/^\.\//, '');
  if (withoutPrefix === 'index.astro') {
    return '/';
  }
  const route = withoutPrefix.replace(/\/index\.astro$/, '').replace(/\.astro$/, '');
  return `/${route}/`;
}

export const GET: APIRoute = ({ site }) => {
  const origin = (site?.toString() ?? 'https://tools.techcapitallab.com').replace(/\/$/, '');
  const pageModules = import.meta.glob('./**/*.astro');

  const paths = Object.keys(pageModules)
    .map(pageFileToPath)
    .sort((a, b) => (a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b)));

  const urls = paths
    .map((pathname) => {
      const loc = escapeXml(`${origin}${pathname}`);
      const lastmod = ROUTE_LASTMOD[pathname] ?? DEFAULT_LASTMOD;
      return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n  </url>`;
    })
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
