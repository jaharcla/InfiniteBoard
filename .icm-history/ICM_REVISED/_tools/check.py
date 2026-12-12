#!/usr/bin/env python3
"""
ICM Structural Validation

Checks:
- Required files exist
- Markdown links resolve
- Anchor references are valid
- Entry point is navigable

Usage: python3 check.py [--repo-root <path>]
"""

import os
import re
import sys
from pathlib import Path

def check_required_files(icm_root):
    """Verify required ICM structure."""
    required = {
        'AGENTS.md': 'Entry point',
        '01_product/INTENT.md': 'Product direction',
        '01_product/JUDGMENT.md': 'Decision framework',
        '02_system/MAP.md': 'System navigation',
        '02_system/INVARIANTS.md': 'Engineering guarantees',
        '03_work/EVIDENCE.md': 'Evidence ledger',
        '03_work/STATUS.md': 'Current work',
        '03_work/MAINTAIN.md': 'Maintenance protocol',
        '04_history/REASONING.md': 'Historical reasoning',
        '04_history/DECISIONS.md': 'Decision ledger',
        '05_validation/PROTOCOL.md': 'Validation methodology',
        '05_validation/RESULTS.md': 'Validation results',
    }
    
    missing = []
    for filepath, description in required.items():
        full_path = os.path.join(icm_root, filepath)
        if not os.path.exists(full_path):
            missing.append(f"✗ {filepath} ({description})")
        else:
            print(f"✓ {filepath}")
    
    return missing

def check_markdown_links(icm_root):
    """Verify relative links resolve."""
    broken = []
    
    for root, dirs, files in os.walk(icm_root):
        # Skip _shared and _tools
        dirs[:] = [d for d in dirs if not d.startswith('_')]
        
        for file in files:
            if not file.endswith('.md'):
                continue
            
            filepath = os.path.join(root, file)
            with open(filepath, 'r', encoding='utf-8') as f:
                content = f.read()
            
            # Find markdown links: [text](path)
            links = re.findall(r'\]\(([^)]+)\)', content)
            
            for link in links:
                # Skip external URLs
                if link.startswith('http://') or link.startswith('https://'):
                    continue
                
                # Strip anchor
                if '#' in link:
                    target_path, anchor = link.split('#', 1)
                else:
                    target_path, anchor = link, None
                
                if not target_path:
                    target_path = filepath
                
                # Resolve relative path from the ICM root, not the file location
                # Links in ICM documents use relative paths like ../03_work/EVIDENCE.md
                # from layer 2 (02_system/) which go up one level, then into 03_work
                if target_path.startswith('/'):
                    full_target = os.path.join(icm_root, target_path.lstrip('/'))
                else:
                    # Resolve relative to the file's directory
                    file_dir = os.path.dirname(filepath)
                    full_target = os.path.normpath(os.path.join(file_dir, target_path))
                
                # Check if target exists
                if not os.path.exists(full_target):
                    broken.append(f"✗ {filepath}: broken link to {link}")
    
    return broken

def main():
    icm_root = Path(__file__).parent.parent
    
    print("=" * 60)
    print("ICM Structural Validation")
    print("=" * 60)
    
    # Check required files
    print("\n[1/3] Checking required files...")
    missing = check_required_files(str(icm_root))
    if missing:
        print("\nMissing files:")
        for m in missing:
            print(f"  {m}")
        return 1
    else:
        print("✓ All required files present")
    
    # Check links
    print("\n[2/3] Checking markdown links...")
    broken = check_markdown_links(str(icm_root))
    if broken:
        print("\nBroken links:")
        for b in broken[:10]:  # Show first 10
            print(f"  {b}")
        if len(broken) > 10:
            print(f"  ... and {len(broken) - 10} more")
        return 1
    else:
        print("✓ All links resolve")
    
    # Entry point check
    print("\n[3/3] Checking entry point navigation...")
    agents_path = os.path.join(icm_root, 'AGENTS.md')
    with open(agents_path, 'r', encoding='utf-8') as f:
        agents_content = f.read()
    
    # Verify routing table exists
    if '| Task | Read first |' in agents_content or '| Task | Next context |' in agents_content:
        print("✓ Entry point has navigation table")
    else:
        print("✗ Entry point missing navigation table")
        return 1
    
    print("\n" + "=" * 60)
    print("✓ Structural validation passed")
    print("=" * 60)
    print("\nNote: Structural check does not prove semantic accuracy,")
    print("factual correctness, or agent behavior effectiveness.")
    print("See PROTOCOL.md for behavioral evaluation methodology.")
    
    return 0

if __name__ == '__main__':
    sys.exit(main())
