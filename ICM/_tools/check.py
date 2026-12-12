#!/usr/bin/env python3
"""Structural check only; no claim of behavioral or runtime verification."""
import argparse
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = {
    'AGENTS.md', '01_product/INTENT.md', '01_product/JUDGMENT.md',
    '02_system/MAP.md', '02_system/INVARIANTS.md', '03_work/STATUS.md',
    '03_work/EVIDENCE.md', '03_work/MAINTAIN.md', '04_history/REASONING.md',
    '04_history/DECISIONS.md', '05_validation/PROTOCOL.md',
    '05_validation/RESULTS.md', '_tools/check.py', 'RECONCILIATION_ACCOUNT.md', '_shared/templates/decision-template.md',
}
LINK = re.compile(r'(?<!!)\[[^\]\n]+\]\(([^)\s]+)\)')


def anchors(path):
    out = set()
    for heading in re.findall(r'^#{1,6}\s+(.+?)\s*$', path.read_text(encoding='utf-8'), re.M):
        slug = re.sub(r'[^\w\- ]', '', heading.lower()).replace(' ', '-')
        candidate, n = slug, 0
        while candidate in out:
            n += 1
            candidate = f'{slug}-{n}'
        out.add(candidate)
    return out


def check(root, repo_root=None):
    errors = []
    docs = sorted(root.rglob('*.md'))
    actual = {p.relative_to(root).as_posix() for p in docs}
    
    # 1. Missing required files
    for relative in sorted(REQUIRED):
        if not (root / relative).is_file():
            errors.append(f'Missing required file: {relative}')
    
    # 2. Uncatalogued Markdown
    for relative in sorted(actual - REQUIRED):
        errors.append(f'Uncatalogued Markdown: {relative} (review and update manifest)')
    
    # 3-5. Link validation
    graph = {p.resolve(): set() for p in docs}
    links = 0
    for p in docs:
        for raw in LINK.findall(p.read_text(encoding='utf-8')):
            link = urlsplit(raw)
            if link.scheme or link.netloc:
                continue
            links += 1
            target = (p.parent / unquote(link.path)).resolve() if link.path else p.resolve()
            
            # 3. Links escaping ICM
            if not target.is_relative_to(root.resolve()):
                errors.append(f'{p.relative_to(root)}: link escapes ICM: {raw}')
            # 4. Broken links
            elif not target.is_file():
                errors.append(f'{p.relative_to(root)}: broken link: {raw}')
            # 5. Broken anchors
            elif link.fragment and (target.suffix != '.md' or unquote(link.fragment) not in anchors(target)):
                errors.append(f'{p.relative_to(root)}: broken anchor: {raw}')
            elif target in graph:
                graph[p.resolve()].add(target)
    
    # 6. Reachability from entry point
    reached, todo = set(), [(root / 'AGENTS.md').resolve()]
    while todo:
        p = todo.pop()
        if p not in reached:
            reached.add(p)
            todo.extend(graph.get(p, set()) - reached)
    
    for p in sorted(set(graph) - reached):
        errors.append(f'Unreachable from AGENTS.md: {p.relative_to(root.resolve())}')
    
    # 7. Repository root integration (if checking against repo)
    if repo_root is not None:
        repo_root = repo_root.resolve()
        entry = repo_root / 'AGENTS.md'
        if not entry.is_file() or 'ICM/AGENTS.md' not in entry.read_text(encoding='utf-8'):
            errors.append('Repository root AGENTS.md missing explicit ICM/AGENTS.md routing')
        if (repo_root / 'ICM').resolve() != root.resolve():
            errors.append('ICM is not at the specified repository root')
        
        # Check source map targets exist
        map_file = root / '02_system/MAP.md'
        if map_file.is_file():
            targets = set(re.findall(r'`([^`\n]+\.(?:mjs|js|html|css|md))`', map_file.read_text(encoding='utf-8')))
            for target in sorted(targets):
                if not (repo_root / target).is_file():
                    errors.append(f'Source map target absent: {target}')
    
    return errors, len(docs), links, len(set(graph) & reached)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repo-root', type=Path, help='Also check actual repository root routing and source-map paths')
    args = parser.parse_args()
    errors, docs, links, reachable = check(ROOT, args.repo_root)
    print(f'Markdown files: {docs}; required files: {len(REQUIRED)}; internal links checked: {links}; reachable: {reachable}/{docs}')
    if errors:
        print('\n'.join('FAIL: ' + e for e in errors))
        return 1
    print('PASS: required files, catalog, internal links/anchors, entry reachability' + (', root routing and source-map paths' if args.repo_root is not None else ''))
    if args.repo_root is None:
        print('SKIP: actual repository integration and source-map checks (no --repo-root)')
    print('NOT TESTED: semantic consistency, live runtime, fresh-agent behavior')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
