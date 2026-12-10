const folders = { mcp: 'mcps', plugin: 'plugins', skill: 'skills' };
const cache = new Map();
let treeCache = null;
let treeExpires = 0;

function safeLink(value) {
  try {
    const url = new URL(String(value || ''));
    return url.protocol === 'https:' ? url.href.slice(0, 1000) : '';
  } catch {
    return '';
  }
}

function manifestEndpoint(entry) {
  const install = entry.install || {};
  const args = Array.isArray(install.args) ? install.args.map(String) : [];
  const transportIndex = args.findIndex(value => value === '--transport');
  const transport = String(install.transport || (transportIndex >= 0 ? args[transportIndex + 1] : '') || '').toLowerCase();
  if (transport && !['http', 'streamable-http'].includes(transport)) return '';
  const raw = install.url || install.endpoint || args.find(value => /^https?:\/\//i.test(value)) || '';
  try {
    const url = new URL(String(raw));
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search) return '';
    return url.href;
  } catch {
    return '';
  }
}

function envInputs(entry) {
  const values = entry.install?.env || entry.env || [];
  if (!Array.isArray(values)) return [];
  return values.slice(0, 8).map(value => ({
    name: String(value?.name || '').slice(0, 80),
    description: String(value?.description || '').slice(0, 240),
    required: value?.required === true,
    url: safeLink(value?.url)
  })).filter(value => /^[A-Za-z_][A-Za-z0-9_]{0,79}$/.test(value.name));
}

function normalize(path, entry, kind) {
  const slug = path.split('/')[2] || '';
  const requiredInputs = envInputs(entry);
  const endpoint = kind === 'mcp' ? manifestEndpoint(entry) : '';
  const serverId = 'cline-' + slug.toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 90);
  const compatible = kind === 'mcp' && Boolean(endpoint) && requiredInputs.length <= 1;
  const compatibilityReason = kind !== 'mcp'
    ? 'Cline plugins and skills can be browsed here; InfiniteBoard connects MCP servers.'
    : !endpoint
      ? 'This MCP entry uses a local or unsupported transport. InfiniteBoard connects hosted HTTPS MCP servers.'
      : requiredInputs.length > 1
        ? 'This server requires multiple credentials; InfiniteBoard currently supports one bearer token.'
        : '';
  const listing = 'https://github.com/cline/marketplace/blob/main/' + path;
  const author = entry.author?.name || entry.author?.username || entry.author || '';
  const homepage = safeLink(entry.homepage || entry.repo || entry.repository) || listing;
  return { id: kind + ':' + slug, kind, connectionId: serverId,
    name: String(entry.name || slug).slice(0, 120),
    description: String(entry.tagline || entry.description || '').slice(0, 800),
    author: String(author).slice(0, 100),
    tags: Array.isArray(entry.tags) ? entry.tags.filter(value => typeof value === 'string').slice(0, 8).map(value => value.slice(0, 40)) : [],
    homepage, listing, verified: entry.verified === true, featured: entry.featured === true,
    compatible, compatibilityReason, requiredInputs, endpoint };
}

async function marketplacePaths() {
  if (treeCache && treeExpires > Date.now()) return treeCache;
  const response = await fetch('https://api.github.com/repos/cline/marketplace/git/trees/main?recursive=1', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'InfiniteBoard' },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error('Cline Marketplace is unavailable (' + response.status + ').');
  const tree = await response.json();
  if (!Array.isArray(tree.tree)) throw new Error('Cline Marketplace registry is invalid.');
  treeCache = tree.tree.filter(item => item.type === 'blob' && /^registry\/(mcps|plugins|skills)\/[^/]+\/entry\.json$/.test(item.path)).map(item => item.path);
  treeExpires = Date.now() + 3600000;
  return treeCache;
}

export async function listMarketplace(kind = 'mcp') {
  const folders = { mcp: 'mcps', plugin: 'plugins', skill: 'skills' };
  const folder = folders[kind];
  if (!folder) throw new Error('Unsupported marketplace category.');
  const cached = cache.get(kind);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const paths = (await marketplacePaths()).filter(path => path.startsWith('registry/' + folder + '/'));
  const records = [];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(12, paths.length) }, async () => {
    while (cursor < paths.length) {
      const path = paths[cursor++];
      try {
        const response = await fetch('https://raw.githubusercontent.com/cline/marketplace/main/' + path, {
          headers: { 'User-Agent': 'InfiniteBoard' }, signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) continue;
        records.push(normalize(path, await response.json(), kind));
      } catch {}
    }
  });
  await Promise.all(workers);
  records.sort((a, b) => Number(b.featured) - Number(a.featured) || a.name.localeCompare(b.name));
  const value = { items: records, updatedAt: new Date().toISOString() };
  cache.set(kind, { value, expiresAt: Date.now() + 3600000 });
  return value;
}

export async function getMarketplaceItem(id) {
  const kind = String(id || '').split(':', 1)[0];
  if (!['mcp', 'plugin', 'skill'].includes(kind)) return null;
  return (await listMarketplace(kind)).items.find(item => item.id === id) || null;
}
