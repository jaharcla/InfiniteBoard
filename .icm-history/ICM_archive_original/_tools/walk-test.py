#!/usr/bin/env python3
"""
Walk test for InfiniteBoard ICM.

Verifies that a fresh agent (or human) can:
1. Find AGENTS.md at the root
2. Understand where everything is within 2 more reads
3. Navigate to any specific task
4. Understand current status from files alone

Run: python3 _tools/walk-test.py
"""

import os
import sys
from pathlib import Path

def test_entry_file():
    """Can we find and read AGENTS.md?"""
    agents_path = Path("AGENTS.md")
    if not agents_path.exists():
        print("❌ AGENTS.md not found at root")
        return False
    
    with open(agents_path) as f:
        content = f.read()
    
    # Check for required sections
    required = ["Navigate by role", "Where am I", "Directory structure"]
    missing = [s for s in required if s not in content]
    
    if missing:
        print(f"❌ AGENTS.md missing sections: {missing}")
        return False
    
    print("✓ AGENTS.md found and contains required navigation")
    return True

def test_navigability():
    """Can a fresh reader find what they need in 2-3 reads?"""
    navigation_paths = {
        "product_direction": "01_principles/PRODUCT_THESIS.md",
        "engineering_decision": "02_architecture/ARCHITECTURAL_FRAMEWORK.md",
        "current_status": "05_current_work/STATUS.md",
        "reasoning": "04_decision_history/CONVERSATION_AND_ANALYSIS.md",
        "constraints": "01_principles/CONSTRAINTS_AND_WHY.md",
    }
    
    all_exist = True
    for role, path in navigation_paths.items():
        if not Path(path).exists():
            print(f"❌ {role} document missing: {path}")
            all_exist = False
        else:
            print(f"✓ {role} document found: {path}")
    
    return all_exist

def test_status_findable():
    """Can we determine current status from STATUS.md alone?"""
    status_path = Path("05_current_work/STATUS.md")
    
    if not status_path.exists():
        print("❌ STATUS.md not found")
        return False
    
    with open(status_path) as f:
        content = f.read()
    
    required_sections = ["Active Work", "Unstarted Work", "Known Gaps"]
    missing = [s for s in required_sections if s not in content]
    
    if missing:
        print(f"❌ STATUS.md missing sections: {missing}")
        return False
    
    print("✓ STATUS.md found with current state information")
    return True

def test_directory_structure():
    """Is the directory structure as documented?"""
    required_dirs = [
        "01_principles",
        "02_architecture",
        "03_implementation",
        "04_decision_history",
        "05_current_work",
        "06_reference",
        "_shared",
        "_tools",
    ]
    
    all_exist = True
    for dir_name in required_dirs:
        if not Path(dir_name).is_dir():
            print(f"❌ Directory missing: {dir_name}/")
            all_exist = False
        else:
            print(f"✓ Directory found: {dir_name}/")
    
    return all_exist

def test_no_orphans():
    """Are there any unreferenced files or folders?"""
    # This is a warning, not a failure
    root_entries = set(e.name for e in Path(".").iterdir() if not e.name.startswith("."))
    
    expected = {"AGENTS.md"} | set([
        "01_principles", "02_architecture", "03_implementation",
        "04_decision_history", "05_current_work", "06_reference",
        "_shared", "_tools"
    ])
    
    unexpected = root_entries - expected
    if unexpected:
        print(f"⚠ Unexpected root entries (not documented): {unexpected}")
    else:
        print("✓ No unexpected root entries")
    
    return len(unexpected) == 0

def main():
    os.chdir(Path(__file__).parent.parent)  # cd to ICM root
    
    tests = [
        ("Entry file (AGENTS.md)", test_entry_file),
        ("Navigability (key documents)", test_navigability),
        ("Status findable", test_status_findable),
        ("Directory structure", test_directory_structure),
        ("No orphaned entries", test_no_orphans),
    ]
    
    print("=" * 60)
    print("InfiniteBoard ICM Walk Test")
    print("=" * 60)
    
    results = []
    for name, test_fn in tests:
        print(f"\n{name}:")
        try:
            results.append(test_fn())
        except Exception as e:
            print(f"❌ Error during test: {e}")
            results.append(False)
    
    print("\n" + "=" * 60)
    passed = sum(results)
    total = len(results)
    print(f"Results: {passed}/{total} tests passed")
    
    if all(results):
        print("✓ ICM structure is navigable by fresh agents")
        return 0
    else:
        print("❌ ICM structure needs fixes")
        return 1

if __name__ == "__main__":
    sys.exit(main())
